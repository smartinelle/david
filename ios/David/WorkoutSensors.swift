import CryptoKit
import UIKit
import CoreLocation
import CoreBluetooth
import CoreMotion
import MapKit
import WebKit

final class WorkoutSensors: NSObject, CLLocationManagerDelegate, CBCentralManagerDelegate, CBPeripheralDelegate {
    weak var host: UIViewController?
    weak var web: WKWebView?
    var backend: URL?
    private var uploadCookie: String?
    private var lastHeartRate: [String:Any]?
    private var lastSpeed: [String:Any]?
    func voiceReadings() -> [String:Any] {
        var readings: [String:Any] = ["workoutId": workout]
        if strap?.state == .connected { readings["hr"] = lastHeartRate }
        if !workout.isEmpty { readings["speed"] = lastSpeed }
        return readings
    }
    private var uploading = false
    private var nextUpload = Date.distantPast
    private let gps = CLLocationManager()
    private let motion = CMMotionActivityManager()
    private var bluetooth: CBCentralManager?
    private var strap: CBPeripheral?
    private var scanning = false
    private var wantsHR = false
    private var peripherals: [UUID: CBPeripheral] = [:]
    private var owner = "", workout = "", segment = ""
    private var motionStarted = false
    private let service = CBUUID(string: "180D"), measurement = CBUUID(string: "2A37")
    private let journal = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("WorkoutSamples", isDirectory: true)
    private var pending: [[String: Any]] = []
    private var receivedSinceFlush = 0

    override init() {
        super.init()
        gps.delegate = self
        gps.desiredAccuracy = kCLLocationAccuracyBest
        gps.distanceFilter = 4
        gps.activityType = .fitness
        gps.pausesLocationUpdatesAutomatically = false
        try? FileManager.default.createDirectory(at: journal, withIntermediateDirectories: true)
    }
    private var file: URL { journal.appendingPathComponent(owner + ".jsonl") }
    private func emit(_ detail: [String: Any]) {
        var event = detail; event["owner"] = owner
        web?.callAsyncJavaScript("window.dispatchEvent(new CustomEvent('david-sensors',{detail:event}))", arguments: ["event": event], in: nil, in: .page) { _ in }
    }
    private func status(_ text: String) { emit(["type":"status","message":text]) }
    func handle(_ command: [String: Any]) {
        guard let who = command["owner"] as? String, who.range(of:"^[0-9a-f]{64}$", options:.regularExpression) != nil else { return }
        let action = command["action"] as? String
        if action == "bind" {
            if owner != who {
                stop()
                if let strap { bluetooth?.cancelPeripheralConnection(strap) }
                lastHeartRate = nil
                wantsHR = false
                uploadCookie = nil
                owner = who
                let saved = (try? Data(contentsOf:file)) ?? Data()
                pending = saved.split(separator:10).compactMap { try? JSONSerialization.jsonObject(with:Data($0)) as? [String:Any] }
            }
            #if !DEBUG
            let boundOwner = owner
            web?.configuration.websiteDataStore.httpCookieStore.getAllCookies { [weak self] cookies in
                guard let self, self.owner == boundOwner else { return }
                let login = cookies.first { cookie in
                    guard cookie.name == "__Host-david", cookie.isSecure, cookie.domain == self.backend?.host else { return false }
                    let digest = SHA256.hash(data: Data(("David athlete v1:" + cookie.value).utf8))
                    return digest.map { String(format: "%02x", $0) }.joined() == boundOwner
                }
                self.uploadCookie = login.flatMap { HTTPCookie.requestHeaderFields(with: [$0])["Cookie"] }
            }
            #endif
            flush(); return
        }
        guard who == owner else { return }
        switch action {
        case "start":
            guard let id=command["id"] as? String, UUID(uuidString:id) != nil, let part=command["segment"] as? String, UUID(uuidString:part) != nil else{return}
            if workout == id && segment == part { return }
            lastSpeed = nil
            workout=id; segment=part
            gps.requestWhenInUseAuthorization()
            gps.allowsBackgroundLocationUpdates=true
            gps.showsBackgroundLocationIndicator=true
            gps.startUpdatingLocation()
            detect()
        case "stop": stop()
        case "detect": detect()
        case "pair":
            wantsHR=true
            if bluetooth == nil { bluetooth=CBCentralManager(delegate:self,queue:nil) }
            else if let bluetooth { centralManagerDidUpdateState(bluetooth) }
        case "flush": flush()
        case "ack":
            guard let ids=command["ids"] as? [String], !ids.isEmpty else{return}
            let set=Set(ids)
            let keep=pending.filter { !set.contains($0["id"] as? String ?? "") }
            do {
                var bytes=Data()
                for p in keep { bytes.append(try JSONSerialization.data(withJSONObject:p)); bytes.append(10) }
                try bytes.write(to:file,options:[.atomic,.completeFileProtectionUntilFirstUserAuthentication])
                pending=keep
                if UIApplication.shared.applicationState == .active { flush() }
            } catch {status("Could not update local sensor storage")}
        case "map":
            func coordinates(_ key: String, limit: Int) -> [CLLocationCoordinate2D] {
                (command[key] as? [[Double]] ?? []).suffix(limit).compactMap { p in
                    guard p.count == 2 else { return nil }
                    let point = CLLocationCoordinate2D(latitude: p[0], longitude: p[1])
                    return CLLocationCoordinate2DIsValid(point) ? point : nil
                }
            }
            if host?.presentedViewController == nil {
                let boundOwner = owner
                let view = RouteView(track: coordinates("track", limit: 400), ride: command["sport"] as? String == "ride",
                                     route: coordinates("route", limit: 600)) { [weak self] points in
                    guard let self, self.owner == boundOwner else { return }
                    self.emit(["type": "route", "points": points])
                }
                host?.present(view, animated: true)
            }
        default: break
        }
    }
    private func detect() {
        guard !motionStarted, CMMotionActivityManager.isActivityAvailable() else{return}
        motionStarted=true
        motion.startActivityUpdates(to:.main){ [weak self] a in
            guard let a, a.confidence != .low else{return}
            if a.cycling || a.running {self?.emit(["type":"activity","sport":a.cycling ? "ride":"run"])}
        }
    }
    private func stop() {
        lastSpeed = nil
        gps.stopUpdatingLocation();workout="";segment=""
        motion.stopActivityUpdates();motionStarted=false
    }
    private func sample(_ values:[String:Any], at:Date) {
        guard !workout.isEmpty, !owner.isEmpty else{return}
        var p=values
        p["at"]=Int64(at.timeIntervalSince1970*1000);p["id"]=UUID().uuidString.lowercased()
        p["segment"]=segment;p["workout"]=workout
        do {
            var bytes=try JSONSerialization.data(withJSONObject:p);bytes.append(10)
            if !FileManager.default.fileExists(atPath:file.path){try Data().write(to:file,options:.completeFileProtectionUntilFirstUserAuthentication)}
            let f=try FileHandle(forWritingTo:file)
            defer {try? f.close()}
            try f.seekToEnd();try f.write(contentsOf:bytes)
            pending.append(p);receivedSinceFlush+=1
            if UIApplication.shared.applicationState == .active {
                if receivedSinceFlush >= 4 { flush() }
            } else if !uploading && Date() >= nextUpload {
                uploadInBackground()
            }
        } catch {status("Could not save sensor sample")}
    }
    // Keep locked-screen measurements available to the coach even while WebKit is suspended.
    private func uploadInBackground() {
        guard let backend, let uploadCookie, let batch = voiceSamples(),
              let body = try? JSONSerialization.data(withJSONObject: batch) else { return }
        var req = URLRequest(url: backend.appendingPathComponent("api/workout"))
        req.httpMethod = "POST"
        req.httpShouldHandleCookies = false
        req.setValue(uploadCookie, forHTTPHeaderField: "Cookie")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = body
        req.timeoutInterval = 15
        let boundOwner = owner
        uploading = true
        URLSession.shared.dataTask(with: req) { [weak self] _, response, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                self.uploading = false
                guard self.owner == boundOwner else { return }
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                let saved = status == 200
                // A batch the server refused cannot succeed later; drop it so newer samples upload.
                let refused = (400..<500).contains(status) && ![401, 408, 429].contains(status)
                self.nextUpload = Date().addingTimeInterval(saved || refused ? 5 : 15)
                if saved || refused { self.acknowledgeVoiceSamples(batch) }
            }
        }.resume()
    }
    func startFromVoice(_ record: [String: Any]) {
        guard let id = record["id"] as? String, let changed = record["changed"] as? Int64 else { return }
        let time = String(format: "%012llx", changed)
        handle(["action":"start", "owner":owner, "id":id, "segment":String(id.prefix(24)) + String(time.suffix(12))])
    }

    func voiceSamples() -> [String:Any]? {
        guard let first = pending.first, let id = first["workout"] as? String else { return nil }
        let points = Array(pending.prefix(while: { $0["workout"] as? String == id }).prefix(200))
        return ["action":"samples", "id":id, "points":points]
    }
    func acknowledgeVoiceSamples(_ batch: [String:Any]) {
        let ids = (batch["points"] as? [[String:Any]] ?? []).compactMap { $0["id"] as? String }
        handle(["action":"ack", "owner":owner, "ids":ids])
    }
    private func flush() {
        receivedSinceFlush=0
        if let first=pending.first,let id=first["workout"] as? String{
            let batch=Array(pending.prefix(while:{$0["workout"] as? String==id}).prefix(180))
            emit(["type":"samples","id":id,"points":batch]);return
        }
        web?.evaluateJavaScript("window.dispatchEvent(new Event('david-flushed'))")
    }
    func locationManager(_ manager:CLLocationManager,didUpdateLocations locations:[CLLocation]){
        for p in locations where p.horizontalAccuracy>=0 && p.horizontalAccuracy<=65 && abs(p.timestamp.timeIntervalSinceNow)<10 {
            var fix: [String:Any] = ["lat":p.coordinate.latitude,"lon":p.coordinate.longitude,"accuracy":p.horizontalAccuracy,"speed":p.speed]
            if p.speed >= 0 && p.speed < 35 {
                lastSpeed = ["value":p.speed, "at":Int64(p.timestamp.timeIntervalSince1970 * 1000)]
            }
            sample(fix, at:p.timestamp)
            if UIApplication.shared.applicationState == .active && !workout.isEmpty {
                (host?.presentedViewController as? RouteView)?.appendWorkoutFix(p.coordinate)
                fix["at"] = Int64(p.timestamp.timeIntervalSince1970 * 1000)
                emit(["type":"fix","id":workout,"point":fix])
            }
        }
    }
    func locationManager(_ manager:CLLocationManager,didFailWithError error:Error){if (error as? CLError)?.code == .denied {status("Turn on location to record your route.")}}
    func centralManagerDidUpdateState(_ central:CBCentralManager){
        guard wantsHR else { return }
        switch central.state {
        case .poweredOn: scan()
        case .unauthorized: status("Allow David to use Bluetooth in iPhone Settings.")
        case .poweredOff: status("Turn on Bluetooth in iPhone Settings.")
        case .unsupported: status("Bluetooth heart rate monitors are unavailable on this device.")
        default: status("Waiting for Bluetooth…")
        }
    }
    private func scan() {
        guard let central=bluetooth, central.state == .poweredOn else {status("Turn on Bluetooth to connect");return}
        if strap?.state == .connected {status("Monitor connected");return}
        guard !scanning else{return}
        scanning = true
        peripherals = Dictionary(uniqueKeysWithValues: central.retrieveConnectedPeripherals(withServices: [service]).map { ($0.identifier, $0) })
        central.scanForPeripherals(withServices: [service])
        status("Searching for heart rate monitors")
        DispatchQueue.main.asyncAfter(deadline:.now()+8) { [weak self] in self?.chooseMonitor() }
    }
    func centralManager(_ central:CBCentralManager,didDiscover peripheral:CBPeripheral,advertisementData:[String:Any],rssi RSSI:NSNumber){
        peripherals[peripheral.identifier]=peripheral
    }
    private func chooseMonitor() {
        bluetooth?.stopScan();scanning=false
        guard !peripherals.isEmpty else {status("No monitor found. Wake the strap and retry.");return}
        let list=UIAlertController(title:"Heart rate monitor",message:nil,preferredStyle:.alert)
        for p in peripherals.values{
            list.addAction(UIAlertAction(title:p.name ?? "Monitor "+String(p.identifier.uuidString.prefix(4)),style:.default){[weak self] _ in self?.strap=p;self?.bluetooth?.connect(p)})
        }
        list.addAction(UIAlertAction(title:"Cancel",style:.cancel))
        host?.present(list,animated:true)
    }
    func centralManager(_ central:CBCentralManager,didConnect peripheral:CBPeripheral){status("Monitor connected");peripheral.delegate=self;peripheral.discoverServices([service])}
    func centralManager(_ central:CBCentralManager,didFailToConnect peripheral:CBPeripheral,error:Error?){status("Connection failed. Tap to retry.")}
    func centralManager(_ central:CBCentralManager,didDisconnectPeripheral peripheral:CBPeripheral,error:Error?){
        lastHeartRate = nil
        status("Monitor disconnected")
        if wantsHR && !workout.isEmpty {central.connect(peripheral)}
    }
    func peripheral(_ peripheral:CBPeripheral,didDiscoverServices error:Error?){
        for s in peripheral.services ?? [] where s.uuid==service {peripheral.discoverCharacteristics([measurement],for:s)}
    }
    func peripheral(_ peripheral:CBPeripheral,didDiscoverCharacteristicsFor service:CBService,error:Error?){
        for c in service.characteristics ?? [] where c.uuid==measurement{peripheral.setNotifyValue(true,for:c)}
    }
    func peripheral(_ peripheral:CBPeripheral,didUpdateValueFor characteristic:CBCharacteristic,error:Error?){
        guard error==nil,characteristic.uuid==measurement,let d=characteristic.value,d.count>=2 else{return}
        var bpm=Int(d[1]); if d[0]&1 != 0 {guard d.count>=3 else{return};bpm+=Int(d[2])<<8}
        guard (25...245).contains(bpm) else{return}
        lastHeartRate = ["value":bpm, "at":Int64(Date().timeIntervalSince1970 * 1000)]
        emit(["type":"heartRate","value":bpm,"at":Int64(Date().timeIntervalSince1970 * 1000)])
        status("Connected · "+String(bpm)+" bpm")
        sample(["hr":bpm],at:Date())
    }
}

import UIKit
import CoreLocation
import CoreBluetooth
import CoreMotion
import MapKit
import WebKit

final class WorkoutSensors: NSObject, CLLocationManagerDelegate, CBCentralManagerDelegate, CBPeripheralDelegate {
    weak var host: UIViewController?
    weak var web: WKWebView?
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
                wantsHR = false
                owner = who
                let saved = (try? Data(contentsOf:file)) ?? Data()
                pending = saved.split(separator:10).compactMap { try? JSONSerialization.jsonObject(with:Data($0)) as? [String:Any] }
            }
            flush(); return
        }
        guard who == owner else { return }
        switch action {
        case "start":
            guard let id=command["id"] as? String, UUID(uuidString:id) != nil, let part=command["segment"] as? String, UUID(uuidString:part) != nil else{return}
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
            else { scan() }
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
                flush()
            } catch {status("Could not update local sensor storage")}
        case "map":
            let track=(command["track"] as? [[Double]] ?? []).prefix(400).compactMap { p -> CLLocationCoordinate2D? in
                guard p.count==2 else{return nil}
                let point=CLLocationCoordinate2D(latitude:p[0],longitude:p[1]);return CLLocationCoordinate2DIsValid(point) ? point:nil
            }
            if host?.presentedViewController == nil { host?.present(RouteView(track:track,ride:command["sport"] as? String=="ride"),animated:true) }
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
            if receivedSinceFlush>=4 && UIApplication.shared.applicationState == .active {flush()}
        } catch {status("Could not save sensor sample")}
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
            sample(["lat":p.coordinate.latitude,"lon":p.coordinate.longitude,"accuracy":p.horizontalAccuracy,"speed":p.speed],at:p.timestamp)
        }
    }
    func locationManager(_ manager:CLLocationManager,didFailWithError error:Error){if (error as? CLError)?.code == .denied {status("Location permission needed")}}
    func centralManagerDidUpdateState(_ central:CBCentralManager){
        if central.state == .poweredOn && wantsHR {scan()} else {status("Bluetooth unavailable")}
    }
    private func scan() {
        guard let central=bluetooth, central.state == .poweredOn else {status("Turn on Bluetooth to connect");return}
        if strap?.state == .connected {status("Monitor connected");return}
        guard !scanning else{return}
        scanning=true;peripherals.removeAll();central.scanForPeripherals(withServices:[service])
        status("Searching for heart rate monitors")
        DispatchQueue.main.asyncAfter(deadline:.now()+4) { [weak self] in self?.chooseMonitor() }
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
    func centralManager(_ central:CBCentralManager,didConnect peripheral:CBPeripheral){peripheral.delegate=self;peripheral.discoverServices([service])}
    func centralManager(_ central:CBCentralManager,didFailToConnect peripheral:CBPeripheral,error:Error?){status("Connection failed. Tap to retry.")}
    func centralManager(_ central:CBCentralManager,didDisconnectPeripheral peripheral:CBPeripheral,error:Error?){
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
        status("Connected · "+String(bpm)+" bpm")
        sample(["hr":bpm],at:Date())
    }
}

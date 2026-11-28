import UIKit
import MapKit
import CoreLocation

final class RouteView: UIViewController, MKMapViewDelegate, CLLocationManagerDelegate {
    private let map = MKMapView()
    private let location = CLLocationManager()
    private let caption = UILabel()
    private let chooseStart = UIButton(type: .system)
    private let locate = UIButton(type: .system)
    private let useRoute = UIButton(type: .system)
    private let savedRoute: [CLLocationCoordinate2D]
    private let saveRoute: ([[Double]]) -> Void
    private let ride: Bool
    private var track: [CLLocationCoordinate2D]
    private var recordedLine: MKPolyline?
    private var plannedLine: MKPolyline?
    private var request: MKDirections?
    private var startPin: MKPointAnnotation?
    private var endPin: MKPointAnnotation?
    private var choosingStart = false
    private var centerOnFix = true

    init(track: [CLLocationCoordinate2D], ride: Bool, route: [CLLocationCoordinate2D], saveRoute: @escaping ([[Double]]) -> Void) {
        self.savedRoute = route
        self.saveRoute = saveRoute
        self.track = track
        self.ride = ride
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        map.frame = view.bounds
        map.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        map.delegate = self
        view.addSubview(map)
        renderTrack()
        if let line = recordedLine { fit(line, animated: false); centerOnFix = false }

        let close = UIButton(type: .close)
        close.accessibilityLabel = "Close route planner"
        close.addAction(UIAction { [weak self] _ in self?.dismiss(animated: true) }, for: .touchUpInside)
        close.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(close)

        caption.font = .preferredFont(forTextStyle: .subheadline)
        caption.numberOfLines = 0
        caption.text = "Tap the map to choose a destination."
        chooseStart.setTitle("Set start on map", for: .normal)
        chooseStart.addAction(UIAction { [weak self] _ in
            self?.choosingStart = true
            self?.caption.text = "Tap your starting point on the map."
        }, for: .touchUpInside)
        locate.setTitle("My location", for: .normal)
        locate.addAction(UIAction { [weak self] _ in self?.useMyLocation() }, for: .touchUpInside)
        let buttons = UIStackView(arrangedSubviews: [chooseStart, locate])
        buttons.distribution = .fillEqually
        useRoute.configuration = .filled()
        useRoute.setTitle("Use this route", for: .normal)
        useRoute.isHidden = true
        useRoute.addAction(UIAction { [weak self] _ in
            guard let self, let line = self.plannedLine, line.pointCount > 1 else { return }
            let count = min(line.pointCount, 600)
            let points = (0..<count).map { index -> [Double] in
                let coordinate = line.points()[index * (line.pointCount - 1) / (count - 1)].coordinate
                return [coordinate.latitude, coordinate.longitude]
            }
            self.saveRoute(points)
            self.dismiss(animated: true)
        }, for: .touchUpInside)
        let panel = UIStackView(arrangedSubviews: [caption, buttons, useRoute])
        panel.axis = .vertical
        panel.spacing = 4
        panel.isLayoutMarginsRelativeArrangement = true
        panel.directionalLayoutMargins = .init(top: 12, leading: 14, bottom: 4, trailing: 14)
        panel.backgroundColor = .secondarySystemBackground
        panel.layer.cornerRadius = 14
        panel.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(panel)
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            close.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -12),
            close.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
            close.widthAnchor.constraint(equalToConstant: 44), close.heightAnchor.constraint(equalToConstant: 44),
            buttons.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            panel.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 14),
            panel.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -14),
            panel.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -28)
        ])
        let tap = UITapGestureRecognizer(target: self, action: #selector(selectPoint(_:)))
        tap.cancelsTouchesInView = false
        for zoom in map.gestureRecognizers ?? [] where (zoom as? UITapGestureRecognizer)?.numberOfTapsRequired == 2 {
            tap.require(toFail: zoom)
        }
        map.addGestureRecognizer(tap)
        if savedRoute.count > 1 {
            let line = MKPolyline(coordinates: savedRoute, count: savedRoute.count)
            plannedLine = line
            map.addOverlay(line)
            fit(line, animated: false)
            centerOnFix = false
            caption.text = "Your planned route. Tap to choose a new destination."
        }
        location.desiredAccuracy = kCLLocationAccuracyBest
        location.delegate = self
    }

    private var currentLocation: CLLocation? {
        guard let fix = location.location, fix.horizontalAccuracy >= 0,
              fix.horizontalAccuracy <= 100, abs(fix.timestamp.timeIntervalSinceNow) < 60 else { return nil }
        return fix
    }
    private var origin: CLLocationCoordinate2D? { startPin?.coordinate ?? currentLocation?.coordinate ?? track.last }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse, .authorizedAlways:
            map.showsUserLocation = true
            manager.startUpdatingLocation()
        case .restricted, .denied:
            caption.text = "Location access is off. Set your start on the map or enable location in Settings."
        @unknown default: break
        }
    }
    private func useMyLocation() {
        if location.authorizationStatus == .denied {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            return
        }
        if let startPin { map.removeAnnotation(startPin); self.startPin = nil }
        choosingStart = false
        centerOnFix = true
        if endPin != nil { calculateRoute() }
        if let fix = currentLocation { handleFix(fix) }
        else {
            caption.text = "Finding your location. You can also set a start on the map."
            locationManagerDidChangeAuthorization(location)
        }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        if let fix = currentLocation { handleFix(fix) }
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if origin == nil { caption.text = "Location unavailable. Set your start on the map." }
    }
    private func handleFix(_ fix: CLLocation) {
        if centerOnFix {
            centerOnFix = false
            map.setRegion(MKCoordinateRegion(center: fix.coordinate, latitudinalMeters: 1400, longitudinalMeters: 1400), animated: true)
            if endPin == nil && !choosingStart { caption.text = "Tap the map to choose a destination." }
        }
        if endPin != nil && request == nil && plannedLine == nil && !choosingStart && awaitingOrigin { calculateRoute() }
    }
    private var awaitingOrigin = false

    @objc private func selectPoint(_ tap: UITapGestureRecognizer) {
        let point = map.convert(tap.location(in: map), toCoordinateFrom: map)
        let pin = MKPointAnnotation()
        pin.coordinate = point
        if choosingStart {
            if let startPin { map.removeAnnotation(startPin) }
            startPin = pin
            pin.title = "Start"
            choosingStart = false
            centerOnFix = false
        } else {
            if let endPin { map.removeAnnotation(endPin) }
            endPin = pin
            pin.title = "Destination"
        }
        map.addAnnotation(pin)
        calculateRoute()
    }
    private func calculateRoute() {
        request?.cancel()
        request = nil
        useRoute.isHidden = true
        if let plannedLine { map.removeOverlay(plannedLine); self.plannedLine = nil }
        guard let endPin else { caption.text = "Tap the map to choose a destination."; return }
        guard let origin else {
            awaitingOrigin = true
            caption.text = "Destination selected. Waiting for GPS, or tap Set start on map."
            return
        }
        awaitingOrigin = false
        let query = MKDirections.Request()
        query.source = MKMapItem(placemark: MKPlacemark(coordinate: origin))
        query.destination = MKMapItem(placemark: MKPlacemark(coordinate: endPin.coordinate))
        if ride {
            if #available(iOS 26.0, *) { query.transportType = .cycling }
            else { caption.text = "Cycling directions require iOS 26. You can still record your ride."; return }
        } else { query.transportType = .walking }
        let job = MKDirections(request: query)
        request = job
        caption.text = "Finding a route…"
        job.calculate { [weak self] response, _ in
            guard let self, self.request === job else { return }
            self.request = nil
            guard let route = response?.routes.first else {
                self.caption.text = "Directions unavailable. Try another destination."
                return
            }
            self.centerOnFix = false
            self.useRoute.isHidden = false
            self.plannedLine = route.polyline
            self.map.addOverlay(route.polyline)
            self.fit(route.polyline, animated: true)
            self.caption.text = String(format: "%.1f km · %d min", route.distance / 1000, Int(ceil(route.expectedTravelTime / 60)))
                + " · " + (route.steps.first { !$0.instructions.isEmpty }?.instructions ?? "Follow the route")
        }
    }
    private func fit(_ line: MKPolyline, animated: Bool) {
        map.setVisibleMapRect(line.boundingMapRect, edgePadding: UIEdgeInsets(top: 80, left: 32, bottom: 170, right: 32), animated: animated)
    }
    func appendWorkoutFix(_ point: CLLocationCoordinate2D) {
        track.append(point)
        renderTrack()
    }
    private func renderTrack() {
        if let recordedLine { map.removeOverlay(recordedLine) }
        guard track.count >= 2 else { return }
        let line = MKPolyline(coordinates: track, count: track.count)
        recordedLine = line
        map.addOverlay(line)
    }
    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        location.stopUpdatingLocation()
        request?.cancel()
        request = nil
    }
    func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
        guard let line = overlay as? MKPolyline else { return MKOverlayRenderer(overlay: overlay) }
        let renderer = MKPolylineRenderer(polyline: line)
        renderer.strokeColor = line === plannedLine ? .systemBlue : .systemOrange
        renderer.lineWidth = 4
        return renderer
    }
}

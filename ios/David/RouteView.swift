import UIKit
import MapKit

final class RouteView:UIViewController,MKMapViewDelegate {
    private let map=MKMapView(), caption=UILabel()
    private let track:[CLLocationCoordinate2D], ride:Bool
    private var planned:MKPolyline?, request:MKDirections?
    init(track:[CLLocationCoordinate2D],ride:Bool){self.track=track;self.ride=ride;super.init(nibName:nil,bundle:nil)}
    required init?(coder:NSCoder){fatalError()}
    override func viewDidLoad(){
        super.viewDidLoad()
        map.frame=view.bounds;map.autoresizingMask=[.flexibleWidth,.flexibleHeight];map.delegate=self
        view.addSubview(map);map.showsUserLocation=true
        if track.count>=2 {
            let line=MKPolyline(coordinates:track,count:track.count);map.addOverlay(line)
            map.setVisibleMapRect(line.boundingMapRect,edgePadding:UIEdgeInsets(top:80,left:40,bottom:80,right:40),animated:false)
        } else {map.setUserTrackingMode(.follow,animated:false)}
        let close=UIButton(type:.close);close.addAction(UIAction{[weak self] _ in self?.dismiss(animated:true)},for:.touchUpInside)
        close.translatesAutoresizingMaskIntoConstraints=false;view.addSubview(close)
        caption.text="Touch and hold a destination for directions";caption.numberOfLines=3;caption.textAlignment = .center
        caption.font = .preferredFont(forTextStyle:.subheadline);caption.backgroundColor = .systemBackground
        caption.translatesAutoresizingMaskIntoConstraints=false;view.addSubview(caption)
        NSLayoutConstraint.activate([close.trailingAnchor.constraint(equalTo:view.safeAreaLayoutGuide.trailingAnchor,constant:-16),close.topAnchor.constraint(equalTo:view.safeAreaLayoutGuide.topAnchor,constant:12),caption.leadingAnchor.constraint(equalTo:view.leadingAnchor,constant:12),caption.trailingAnchor.constraint(equalTo:view.trailingAnchor,constant:-12),caption.bottomAnchor.constraint(equalTo:view.safeAreaLayoutGuide.bottomAnchor,constant:-12)])
        map.addGestureRecognizer(UILongPressGestureRecognizer(target:self,action:#selector(route(_:))))
    }
    @objc private func route(_ gesture:UILongPressGestureRecognizer){
        guard gesture.state == .began else{return}
        guard let origin=map.userLocation.location?.coordinate ?? track.last else{caption.text="Start a workout and allow location to get directions.";return}
        let dest=map.convert(gesture.location(in:map),toCoordinateFrom:map)
        let r=MKDirections.Request();r.source=MKMapItem(placemark:MKPlacemark(coordinate:origin));r.destination=MKMapItem(placemark:MKPlacemark(coordinate:dest))
        if ride {if #available(iOS 26.0,*){r.transportType = .cycling}else{caption.text="Cycling directions require iOS 26.";return}}else{r.transportType = .walking}
        request?.cancel();let job=MKDirections(request:r);request=job
        caption.text="Finding route…"
        job.calculate{[weak self] response,_ in
            guard let self,self.request===job else{return}
            if let old=self.planned {self.map.removeOverlay(old);self.planned=nil}
            self.map.removeAnnotations(self.map.annotations.filter{!($0 is MKUserLocation)})
            guard let route=response?.routes.first else{self.caption.text="No route available here.";return}
            self.planned=route.polyline;self.map.addOverlay(route.polyline)
            let pin=MKPointAnnotation();pin.coordinate=dest;self.map.addAnnotation(pin)
            self.caption.text=String(format:"%.1f km · %d min",route.distance/1000,Int(ceil(route.expectedTravelTime/60)))+" · "+(route.steps.first(where:{!$0.instructions.isEmpty})?.instructions ?? "Follow the route")
        }
    }
    func mapView(_ mapView:MKMapView,rendererFor overlay:MKOverlay)->MKOverlayRenderer{
        guard let line=overlay as? MKPolyline else{return MKOverlayRenderer(overlay:overlay)}
        let r=MKPolylineRenderer(polyline:line);r.strokeColor=line===planned ? .systemBlue:.systemOrange;r.lineWidth=4;return r
    }
}

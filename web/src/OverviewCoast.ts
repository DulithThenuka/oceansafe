import * as L from 'leaflet';
import type {MultiPolygon} from 'geojson';

// Natural Earth via world-atlas. Generalized land at 1:50m, Sri Lanka at 1:10m.
// This layer provides regional context only and contains no depth or navigation data.
export function overviewCoast(view:L.Map,failed:()=>void){
  const layer=L.layerGroup().addTo(view);
  const abort=new AbortController();
  let active=true;
  const renderer=L.canvas({pane:'mcLand',padding:.35});
  renderer.addTo(view);
  const grid=L.layerGroup().addTo(layer);
  function graticule(){
    grid.clearLayers();
    const bounds=view.getBounds(),south=bounds.getSouth(),north=bounds.getNorth();
    const west=bounds.getWest(),east=bounds.getEast();
    const target=(east-west)*130/view.getSize().x;
    const interval=[.0005,.001,.002,.005,.01,.02,.05,.1,.2,.5,1,2,5,10,20,30,60,90].find(x=>x>=target)??90;
    const style={renderer,pane:'mcLand',interactive:false,weight:1,color:'#b8e8d9',opacity:.1,dashArray:'3 5'};
    for(let x=Math.ceil(west/interval)*interval;x<east;x+=interval){
      L.polyline([[south,x],[north,x]],style).addTo(grid);
    }
    for(let y=Math.ceil(south/interval)*interval;y<north;y+=interval){
      L.polyline([[y,west],[y,east]],style).addTo(grid);
    }
  }
  view.on('moveend',graticule);
  const url=new URL('./marineLand.json',import.meta.url);
  fetch(url,{signal:abort.signal}).then(r=>{
    if(!r.ok)throw new Error();
    return r.json() as Promise<MultiPolygon>;
  }).then(data=>{
    if(!active)return;
    const land=L.geoJSON(data,{interactive:false,pane:'mcLand',style:()=>({
      renderer,interactive:false,weight:1.4,color:'#6da393',opacity:.88,fillColor:'#254941',fillOpacity:1
    })});
    land.addTo(layer);graticule();
    layer.addLayer(L.marker([7.62,80.72],{pane:'mcLand',interactive:false,keyboard:false,
      icon:L.divIcon({className:'mcIsland',html:'SRI LANKA',iconSize:[120,20],iconAnchor:[60,10]})}));
    const scale=()=>view.getContainer().classList.toggle('mcRegional',view.getZoom()>=7&&view.getZoom()<=8);
    scale();view.on('zoomend',scale);
    layer.once('remove',()=>{view.off('zoomend',scale);view.getContainer().classList.remove('mcRegional');});
  }).catch(()=>{if(active)failed();});
  return ()=>{active=false;view.off('moveend',graticule);abort.abort();layer.remove();renderer.remove();};
}

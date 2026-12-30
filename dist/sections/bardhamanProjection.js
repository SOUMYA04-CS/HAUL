// Bardhaman OSM -> HAUL game coordinate transform.
// Source coordinates are WGS84. Projection is UTM Zone 45N (EPSG:32645).
// Game axes: +X east, +Z south. The Wow Biryani anchor is a protected map endpoint.
const A=6378137;
const E2=0.0066943799901413165;
const K0=0.9996;
const DEG=Math.PI/180;
const LON0=87*DEG;
const FALSE_EASTING=500000;
const FALSE_NORTHING=10000000;

export const BARDHAMAN_MAP_TRANSFORM=Object.freeze({
  projection:'EPSG:32645',
  scale:0.476,
  anchor:Object.freeze({
    name:'Wow Biryani',
    lat:23.2602,
    lon:87.8727,
    gameX:135.7,
    gameZ:-472.2
  })
});

export function projectUtm45N(lat,lon){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<=-80||lat>=84||lon<-180||lon>180){
    throw new RangeError('Expected valid WGS84 latitude/longitude for UTM Zone 45N');
  }
  const phi=lat*DEG,lambda=lon*DEG;
  const ep2=E2/(1-E2);
  const sinPhi=Math.sin(phi),cosPhi=Math.cos(phi),tanPhi=Math.tan(phi);
  const n=A/Math.sqrt(1-E2*sinPhi*sinPhi);
  const t=tanPhi*tanPhi,c=ep2*cosPhi*cosPhi;
  const aa=cosPhi*(lambda-LON0);
  const e4=E2*E2,e6=e4*E2;
  const m=A*((1-E2/4-3*e4/64-5*e6/256)*phi
    -(3*E2/8+3*e4/32+45*e6/1024)*Math.sin(2*phi)
    +(15*e4/256+45*e6/1024)*Math.sin(4*phi)
    -(35*e6/3072)*Math.sin(6*phi));
  const easting=FALSE_EASTING+K0*n*(aa+(1-t+c)*aa**3/6
    +(5-18*t+t*t+72*c-58*ep2)*aa**5/120);
  const northing=FALSE_NORTHING+K0*(m+n*tanPhi*(aa*aa/2
    +(5-t+9*c+4*c*c)*aa**4/24
    +(61-58*t+t*t+600*c-330*ep2)*aa**6/720));
  return Object.freeze({easting,northing});
}

const anchorUtm=projectUtm45N(
  BARDHAMAN_MAP_TRANSFORM.anchor.lat,
  BARDHAMAN_MAP_TRANSFORM.anchor.lon
);

export function bardhamanToGame(lat,lon){
  const p=projectUtm45N(lat,lon);
  const scale=BARDHAMAN_MAP_TRANSFORM.scale;
  return Object.freeze({
    x:BARDHAMAN_MAP_TRANSFORM.anchor.gameX+(p.easting-anchorUtm.easting)*scale,
    z:BARDHAMAN_MAP_TRANSFORM.anchor.gameZ-(p.northing-anchorUtm.northing)*scale
  });
}

export function getBardhamanProjectionAnchor(){
  return Object.freeze({...anchorUtm});
}

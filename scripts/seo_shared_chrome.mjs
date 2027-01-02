/** Compact repeated prerender chrome without changing navigation destinations,
 * content, metadata or attribution. The external SVG retains the original
 * geometry, explicit fills and accessibility-hidden wrapper. */
import {createHash} from 'node:crypto';
const markGeometry="<rect width=\"120\" height=\"120\" rx=\"25\" fill=\"#143d2f\"/><path d=\"M18 18 Q18 54 42 57 L51 31 L68 55 Q96 50 99 19\" fill=\"none\" stroke=\"#ff2677\" stroke-width=\"13\" stroke-linecap=\"square\"/><path d=\"M30 66 L54 42 L78 62 L69 90 L39 90Z\" fill=\"#e4ffbe\"/><path d=\"M77 63 L108 73 L74 79Z\" fill=\"#ff2677\"/><circle cx=\"57\" cy=\"65\" r=\"3.7\" fill=\"#143d2f\"/>";
export const SEO_BRAND_SVG='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><g id="m">'+markGeometry+'</g></svg>';
export const SEO_BRAND_ASSET='cbm-'+createHash('sha256').update(SEO_BRAND_SVG).digest('hex').slice(0,12)+'.svg';
const attr=value=>String(value).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
export function seoBrandMark(base=''){
  return '<svg viewBox="0 0 120 120" aria-hidden="true"><use href="'+attr(base+'/assets/'+SEO_BRAND_ASSET+'#m')+'"/></svg>';
}
/** Only explicit generated navigation anchors use this helper. Leave all
 * absolute external URLs, canonical/structured data and credits untouched. */
export function seoNavigationHref(site,href){
  const origin=new URL(site).origin;
  return typeof href==='string'&&href.startsWith(origin+'/')&&!href.startsWith(origin+'//')?href.slice(origin.length):href;
}

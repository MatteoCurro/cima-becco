/** Set only with the verified origin emitted by verify_community_seo.mjs. Default off. */
export function communityRobotsDirective(site, verifiedOrigin = '') {
  try {
    const url = new URL(site);
    if(url.protocol!=='https:'||url.pathname!=='/'||url.search||url.hash||url.origin!==verifiedOrigin)return '';
    return 'Sitemap: '+url.origin+'/sitemap-community.xml\n';
  }catch{return '';}
}

import { USERNAME_MAX, usernameProblem } from './username';

/** Sei famiglie grammaticali, gergo montagna/arrampicata/boulder.
 * Il tono prende in giro le capacità del climber, mai la sicurezza o gruppi protetti.
 * Niente codici, hash o suffissi numerici; unicità garantita dal database.
 */
const PATTERNS: ReadonlyArray<{ heads: readonly string[]; tails: readonly string[] }> = [
  { heads: ["boulderista","falesista","placcarolo","tacchettaro","svasonauta","ghisatore","magneziaro","rinviatore","fessurista","toproper","gradista","camoscio","stambecco","caprone","scarpone","ramponcino","polpaccio","cruxista","bivaccaro","incastrista","moschettonaro","appigliaro","tallonista","svasatore","strapiombista","alpinista","blocchista","flashatore","traversista","apritore","cadinista","zainaro","ferratista"], tails: ["da-strapazzo","da-divano","da-cesso","del-cazzo","col-panico","con-ansia","senza-fiato","senza-pelle","senza-dita","in-mutande","da-polli","fuori-grado","in-pensione","in-agonia","di-cartone","con-ghisa","da-salotto","senza-piedi","sul-divano","in-sciopero","col-cerotto","in-crisi","senza-grip","col-mugugno","in-frana","di-marmellata","in-disgrazia","a-credito","in-coda","con-la-panza","di-merda","allo-sbaraglio"] },
  { heads: ["pippa","pirla","somaro","mona","schiappa","brocco","pollo","disastro","ciabatta","pagliaccio","fallito","cialtrone","cazzone","bidone","fenomeno","scemo","impedito","sfigato","campione","paguro","broccolo","testone","cretino","sciagurato","disperso","disadattato","zavorra","patacca","coglione","stronzo","cialtrona","moscio"], tails: ["sul-crux","in-placca","al-rinvio","in-falesia","sul-blocco","in-catena","in-sosta","nel-diedro","sul-tetto","sulla-svasa","in-fessura","al-topout","in-aderenza","sul-traverso","nel-camino","sul-dyno","al-boulder","alla-base","nel-canale","sulla-cengia","sul-sesto","sui-piedi","senza-prese","al-secondo","sul-masso","sulla-cresta","sotto-spit","col-grigri","in-doppia","in-palestra","in-parete","sul-grado"] },
  { heads: ["rinvio","friend","magnesite","crashpad","grigri","scarpette","gaston","regletta","svasa","tallone","spit","tacca","pinza","placca","catena","sosta","diedro","crux","strapiombo","toprope","corda","imbrago","tallonaggio","mantle","dyno","mono","bidito","fessura","camino","sloper","gancio","boulder","lancio","blocco","rampone","campusing","ghisa"], tails: ["del-disagio","da-pirla","da-pippa","del-cazzo","di-sto-cazzo","della-vergogna","dei-disperati","da-strapazzo","da-divano","in-sciopero","del-panico","del-pollo","da-bidone","per-finta","in-mutande","in-agonia","da-cesso","con-ansia","senza-dignita","del-fallito","fuori-grado","sul-divano","a-credito","di-cartone","del-brocco","da-cialtroni","col-mugugno","al-contrario","della-sfiga","del-coglione","di-merda"] },
  { heads: ["re","duca","conte","mago","guru","profeta","barone","principe","sultano","ministro","imperatore","bidello","presidente","sindaco","capo","dio","vicere","rottame","santo","martire"], tails: ["della-ghisa","del-mungo","del-crux","del-panico","del-flash","del-toprope","del-rinvio","del-fiasco","del-tallonaggio","del-divano","dello-svaso","della-pippa","della-placca","del-bidito","del-topout","del-disagio","dei-piedini","del-polverone","della-sosta","dei-ramponi","delle-tacche","del-grigri","del-crashpad","del-diedro","del-campetto","del-pacco"] },
  { heads: ["cado","mollo","piango","sghiso","urlo","tremo","cedo","bestemmio","frigno","sclero","patisco","barcollo","fallisco","impreco","scivolo","rutto","sbrocco","arranco","straparlo","evaporo","svengo"], tails: ["sul-crux","in-sosta","nel-diedro","sul-blocco","alla-base","in-placca","sul-topout","al-rinvio","sulla-svasa","sul-tetto","in-falesia","in-parete","sulla-cengia","al-primo","in-aderenza","in-traverso","nel-camino","al-secondo","sui-piedi","nella-neve","sul-sesto"] },
  { heads: ["sbaglio","odio","temo","cerco","sogno","evito","maledico","perdo","sfido","rimpiango","scambio","divoro","nego","tradisco","dimentico"], tails: ["il-crux","il-flash","il-rinvio","il-grado","la-catena","il-topout","il-tallone","la-placca","la-svasa","il-bidito","le-reglette","il-dyno","il-friend","lo-spit","il-riposo","il-camino","le-scarpette","il-tetto","la-cengia","il-grigri"] },
];
const CURATED: readonly string[] = ["mungo-il-rinvio","flasho-il-divano","sghiso-sul-6a","pippa-sulla-placca","coglione-al-rinvio","pirla-sul-crux","boulderista-da-cesso","marmotta-senza-grip","ghisa-della-madonna","piedi-di-ricotta","crux-del-cazzo","catena-del-disagio","scarpette-di-cartone","placca-del-pirla","regletta-di-merda","svaso-senza-pieta","friend-per-finta","guru-del-toprope","re-del-mungo","conte-della-ghisa","piango-sul-tallonaggio","dyno-da-straccioni","mollo-sul-verticale","mungo-da-seduto","piede-sinistro-marcio","sosta-del-pollo","flasha-il-divano","principe-del-panico","cazzone-sul-crux","ghisa-senza-pieta","piango-in-catena","crashpad-da-pirla","gaston-del-disagio","pippa-in-aderenza","sotto-il-crux","rincorro-la-catena","topo-da-strapiombo","falesista-in-ciabatte","polpaccio-di-marmo","piango-sulla-regletta","salgo-solo-a-parole","mago-del-rinvio","pirla-sulla-svasa","fallito-da-toprope","stambecco-senza-grip","mona-sulla-placca","crux-da-sfigati","sclero-sul-bidito","campione-del-mungo","somaro-in-fessura","disastro-in-falesia","regletta-senza-pieta","bido-del-disagio","pippa-al-topout","sfigato-in-sosta","spalmo-il-panico","flasho-da-seduto","faccio-finta-di-flash","scarpone-senza-pelle","imbrago-da-coglione","svaso-da-panico","pippa-col-magnesio","mollo-sulla-placca","cricchetto-del-disagio","leggo-solo-le-guide","mungo-il-pacco","re-del-grado-finto","ghisa-permanente","bidito-del-panico","manco-il-topout"];
const POOL: readonly string[] = [...new Set([
  ...PATTERNS.flatMap(({ heads, tails }) => heads.flatMap((h) => tails.map((t) => h + '-' + t))),
  ...CURATED,
])].filter((n) => n.length <= USERNAME_MAX && usernameProblem(n) === null);
export const BATTLE_NAME_VARIANTS = POOL.length;

function choose(max: number): number {
  const a = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(a);
    return a[0] % max;
  }
  return Math.floor(Math.random() * max);
}
export function isLegacyProvisionalHandle(name: string): boolean {
  return /^becco_[a-f0-9]{12,18}$/i.test(name);
}
/** Cambia soltanto la bozza del form: il nome salvato non viene toccato. */
export function generateBattleName(previousName = '', randomIndex: (max: number) => number = choose): string {
  const len = POOL.length;
  const raw = Math.trunc(randomIndex(len));
  const index = ((raw % len) + len) % len;
  const previous = previousName.trim().toLowerCase();
  const candidate = POOL[index];
  return candidate === previous ? POOL[(index + 1) % len] : candidate;
}

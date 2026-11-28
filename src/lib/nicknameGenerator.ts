import { USERNAME_MAX, usernameProblem } from './username';

/**
 * Il Becco assegna un nome da battaglia, non una sequenza di parole casuali:
 * nome (animale, oggetto o personaggio montano) + situazione ironica.
 * Ogni situazione è una locuzione invariabile, così anche i nomi femminili
 * restano grammaticalmente sensati. Tutto locale, senza query su altri profili.
 */
const SUBJECTS = [
  'caprone', 'camoscio', 'stambecco', 'scarpone', 'bivacco', 'polpaccio',
  'ramponcino', 'cartografo', 'sasso', 'ghiro', 'rifugista', 'tornante',
  'goretex', 'moschettone', 'panino', 'marmotta', 'sentierista',
  'formaggino', 'alpinista', 'pinguino', 'traversino', 'zaino',
  'carrucola', 'calzino', 'poncho', 'stambecchetto',
] as const;

const SITUATIONS = [
  'in-pigiama', 'senza-fiato', 'con-ansia', 'in-ferie', 'col-panino',
  'in-mutande', 'da-salotto', 'in-sciopero', 'col-caffe', 'col-poncho',
  'senza-gps', 'in-incognito', 'fuori-forma', 'col-cerotto',
  'con-patate', 'col-gelato', 'a-rate', 'in-pausa', 'col-mugugno',
  'sul-divano', 'in-fuga', 'sotto-coperta', 'con-gli-sci', 'in-coda',
  'di-cartone', 'in-ritardo', 'con-torcia', 'senza-bussola',
  'col-borsone', 'con-la-mappa',
] as const;

/** Un indice random con crypto disponibile, fallback solo per vecchi browser. */
function choose(max: number): number {
  const a = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(a);
    return a[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/** Il formato del fallback storico del trigger, non un match generico "becco". */
export function isLegacyProvisionalHandle(name: string): boolean {
  return /^becco_[a-f0-9]{12,18}$/i.test(name);
}

/**
 * Generatore non esaustivo: centinaia di combinazioni base e milioni di
 * varianti con codice disambiguante. L'unicità finale la verifica SEMPRE
 * il vincolo UNIQUE del database, non una query sui profili privati.
 * Un eventuale nome corrente è escluso, senza sovrascriverlo finché non si salva.
 */
export function generateBattleName(
  previousName = '',
  randomIndex: (max: number) => number = choose,
): string {
  const previous = previousName.trim().toLowerCase();
  for (let i = 0; i < 80; i++) {
    const base = SUBJECTS[randomIndex(SUBJECTS.length)] + '-' +
      SITUATIONS[randomIndex(SITUATIONS.length)];
    const useSuffix = randomIndex(4) === 0;
    const suffix = randomIndex(36 ** 4).toString(36).padStart(4, '0');
    const candidate = useSuffix ? base + '-' + suffix : base;
    if (candidate.length > USERNAME_MAX || candidate.toLowerCase() === previous) continue;
    if (usernameProblem(candidate) === null) return candidate;
  }
  // Fall-back coerente se una sorgente random restituisce sempre lo stesso indice.
  const a = 'becco-in-ferie-' + randomIndex(36 ** 4).toString(36).padStart(4, '0');
  return a.toLowerCase() === previous ? 'sasso-in-ferie-0001' : a;
}

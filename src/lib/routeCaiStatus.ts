/** The source's state of cataloguing, never inferred from coordinates or a technical grade. */
export function routeCaiCatalogStatus(value: unknown): string | null {
  switch (value) {
    case 0: return 'SDA 0 · Rilievo CAI e grado non indicati';
    case 1: return 'SDA 1 · Grado indicato, rilievo CAI non indicato';
    case 2: return 'SDA 2 · Rilievo CAI indicato, grado non indicato';
    case 3: return 'SDA 3 · In attesa di validazione CAI';
    case 4: return 'SDA 4 · Validato nel catasto CAI';
    default: return null;
  }
}

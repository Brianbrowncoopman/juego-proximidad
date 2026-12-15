export function normalizarTablero(tableroCrudo: unknown, tamano: number): string[] {
  const resultado = Array(tamano).fill('.') as string[];
  if (Array.isArray(tableroCrudo)) {
    for (let i = 0; i < tamano; i++) {
      resultado[i] = tableroCrudo[i] || '.';
    }
  } else if (tableroCrudo && typeof tableroCrudo === 'object') {
    const mapa = tableroCrudo as Record<string, string>;
    for (let i = 0; i < tamano; i++) {
      resultado[i] = mapa[String(i)] || '.';
    }
  }
  return resultado;
}
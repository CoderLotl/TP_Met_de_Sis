// Compartido entre Mapa.svelte (donde se arrastran los equipos) y Home.svelte
// (donde se ven en el dashboard). El ancho/alto del plano ahora es por área
// (columnas width/height en la tabla areas, editables desde Mapa.svelte) —
// acá solo queda el tamaño del cuadrado de cada equipo, que sigue siendo fijo.
export const BOX_SIZE = 110;

export function clamp(value, max)
{
    return Math.max(0, Math.min(max, value));
}

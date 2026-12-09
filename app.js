// generator.js

/**
 * Генерирует сетку жаккардового узора.
 * Ряды распределяются честной монеткой: каждый ряд независимо
 * становится базовым или жаккардовым с вероятностью 50/50.
 *
 * @param {number} width  — количество петель в горизонтальном раппорте (3–20)
 * @param {number} height — количество рядов в вертикальном раппорте (3–20)
 * @param {number} colors — количество цветов (2–5)
 * @returns {{ grid: number[][], rowTypes: string[] }}
 */
function generatePattern(width, height, colors) {
  if (!Number.isInteger(width)  || width  < 3 || width  > 20) throw new Error('width: 3–20');
  if (!Number.isInteger(height) || height < 3 || height > 20) throw new Error('height: 3–20');
  if (!Number.isInteger(colors) || colors < 2 || colors > 5)  throw new Error('colors: 2–5');

  const rowTypes = [];
  const grid = [];

  for (let r = 0; r < height; r++) {
    const isBase = Math.random() < 0.5;          // чистая монетка
    rowTypes.push(isBase ? 'base' : 'jacquard');

    const row = [];
    for (let c = 0; c < width; c++) {
      row.push(isBase ? 0 : Math.floor(Math.random() * colors));
    }
    grid.push(row);
  }

  return { grid, rowTypes };
}

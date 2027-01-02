import { t } from '../../../i18n';

export interface BookDesign {
  title: string;
  color: string;
  panel: string;
  ink: string;
  scale: number;
  thick: number;
  open?: boolean;
}

export const BOOKS: readonly BookDesign[] = [
  { title: 'Português', color: '#0c2d70', panel: '#34699b', ink: '#f6f0dc', scale: 1.05, thick: 0.17 },
  { title: 'Inglês', color: '#e7eaee', panel: '#acd0a1', ink: '#234d3a', scale: 1, thick: 0.13 },
  { title: 'Matemática', color: '#f3c300', panel: '#ffdf70', ink: '#4b2954', scale: 0.95, thick: 0.12 },
  { title: 'Geometria', color: '#f2c800', panel: '#f5e470', ink: '#16416d', scale: 0.95, thick: 0.15, open: true },
  { title: 'Geografia', color: '#75308c', panel: '#af79b7', ink: '#fff2d8', scale: 0.8, thick: 0.15 },
  { title: 'História', color: '#1b3a86', panel: '#6f8fc1', ink: '#fff2d8', scale: 0.75, thick: 0.14 },
  { title: 'Física', color: '#00a3e0', panel: '#79cbef', ink: '#0b2a63', scale: 0.8, thick: 0.18 },
];

// Exact output of bookSlots() from the pinned book-layout.ts, with its default seed of 11.
// Storing the finished coordinates avoids recomputing the original packing search at startup.
export const BOOK_SLOTS = [
  [0.188356984714031, 1.1045303990868356, -0.18055330470444803],
  [-1.273216352407736, 0.7250801336835109, 1.2870770298347536],
  [1.1962045287335106, 0.2520759330129088, -1.951525831748399],
  [1.6836741962454835, -0.08551559616907198, 1.7948474281313398],
  [-1.584847875127306, -0.17512411690690996, -1.3699136925145912],
  [0.5145016138944438, -0.8045258360017133, -0.422981905464945],
  [-0.7092327279874469, -1.0165209167055607, 0.8383260062682103],
] as const;

function textureCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('A 2D context is required to draw the textbook textures.');
  return { canvas, context };
}

/** Original, geometric schoolbook artwork with generic subjects, no publisher marks or source images. */
export function drawCover(book: BookDesign, index: number) {
  const { canvas, context } = textureCanvas(512, 1024);
  context.scale(1, 1024 / 717);
  context.fillStyle = book.color;
  context.fillRect(0, 0, 512, 717);
  context.fillStyle = book.panel;
  context.fillRect(0, 88, 512, 405);

  context.save();
  context.beginPath();
  context.rect(0, 88, 512, 405);
  context.clip();
  context.strokeStyle = book.ink;
  context.lineWidth = 5;
  context.globalAlpha = 0.64;
  context.translate(306 - index * 13, 288);
  context.rotate(index * 0.29);
  for (let ring = 1; ring <= 5; ring++) {
    const size = 32 + ring * 28;
    context.beginPath();
    for (let vertex = 0; vertex <= 3 + index; vertex++) {
      const angle = vertex * Math.PI * 2 / (3 + index) - Math.PI / 2;
      context.lineTo(Math.cos(angle) * size, Math.sin(angle) * size);
    }
    context.stroke();
  }
  context.restore();

  context.fillStyle = book.ink;
  context.fillRect(42, 528, 66, 4);
  context.font = '700 48px system-ui, sans-serif';
  context.fillText(book.title, 42, 594, 428);
  context.font = '600 20px system-ui, sans-serif';
  context.fillText(t('CADERNO DE ESTUDO'), 44, 641);
  return canvas;
}

export function drawSpine(book: BookDesign) {
  const width = Math.round(1024 * (book.thick + 0.01) / 1.4);
  const { canvas, context } = textureCanvas(128, 1024);
  context.scale(128 / width, 1);
  context.fillStyle = book.color;
  context.fillRect(0, 0, width, 1024);
  context.fillStyle = book.ink;
  context.globalAlpha = 0.7;
  for (const y of [70, 92, 924, 946]) context.fillRect(0, y, width, 7);
  context.globalAlpha = 1;
  context.font = `700 ${Math.round(width * 0.46)}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.translate(width / 2, 512);
  context.rotate(Math.PI / 2);
  context.fillText(book.title, 0, 4, 760);
  return canvas;
}

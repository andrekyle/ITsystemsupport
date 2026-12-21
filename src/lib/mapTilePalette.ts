import * as L from 'leaflet';

// Recolor the basemap separately from markers and controls. Keep dark labels
// and fine road edges intact by blending only flat geographic fill colors.
export class PaletteTileLayer extends L.TileLayer {
  createTile(coords: L.Coords, done: L.DoneCallback) {
    const canvas = document.createElement('canvas');
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      // Preserve the full source resolution, including higher-resolution tiles.
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) { done(new Error('Map canvas unavailable'), canvas); return; }
      context.drawImage(image, 0, 0);
      try {
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
        const data = pixels.data;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i], g = data[i + 1], b = data[i + 2];
          let target: number[] | undefined;
          if (b > r + 18 && g > r + 12 && r > 100) target = [163, 204, 239];
          else if (g > r + 8 && g > b + 5 && g > 145) target = [198, 224, 183];
          else if (r > 225 && g > 220 && b > 205 && r >= g && g >= b && r - b < 42) target = [245, 244, 239];
          else if (r > 225 && g > 160 && g < 225 && b < g - 18) target = [248, 207, 122];
          if (target) {
            for (let channel = 0; channel < 3; channel++) data[i + channel] = Math.round(data[i + channel] * .25 + target[channel] * .75);
          }
        }
        context.putImageData(pixels, 0, 0);
      } catch {
        // If a server disallows pixel access, retain its original colored tile.
      }
      done(undefined, canvas);
    };
    image.onerror = () => done(new Error('Map tile could not load'), canvas);
    image.src = this.getTileUrl(coords);
    return canvas;
  }
}

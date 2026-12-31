import { AsciiRenderer } from "@/lib/vendor/ascii-sharks/renderer";
import {
  SHARK_NODES,
  type Shark,
  type World,
} from "@/lib/vendor/ascii-sharks/world";

const WIDTH = 256;
const HEIGHT = 160;
const LENGTH = 200;

export type FishSprite = {
  canvas: HTMLCanvasElement;
  draw: (phase: number, direction: 1 | -1, slope: number) => void;
};

/** Draws one sidebar goldfish swimming in place, for use as a texture. */
export function createFishSprite(): FishSprite {
  const canvas = document.createElement("canvas");
  const renderer = new AsciiRenderer(canvas);
  renderer.resize(WIDTH, HEIGHT, 2);

  const fish: Shark = {
    id: 1,
    kind: "classic",
    length: LENGTH,
    nodes: new Float32Array(SHARK_NODES * 2),
    heading: 0,
    speed: 60,
    phase: 0,
    turn: 0,
    hunger: 0,
    wander: 0,
    orbitDir: 1,
    orbitRadius: 0,
    target: null,
    retargetAt: 0,
    depth: 1,
  };
  // The renderer only reads these fields, so skip the flocking simulation.
  const world = {
    time: 0,
    sharks: [fish],
    fish: [],
    events: [],
    pointer: { x: 0, y: 0, active: false },
  } as unknown as World;

  return {
    canvas,
    draw(phase, direction, slope) {
      for (let n = 0; n < SHARK_NODES; n++) {
        const along = LENGTH * (0.5 - n / (SHARK_NODES - 1));
        fish.nodes[n * 2] = WIDTH / 2 + direction * along;
        fish.nodes[n * 2 + 1] = HEIGHT / 2 + slope * along;
      }
      fish.phase = phase;
      world.time = phase / 4;
      // A long time step clears the wake, which would pile up on a fish that
      // never leaves its canvas.
      renderer.render(world, 10);
    },
  };
}

export type PadState = Pick<Gamepad, 'axes' | 'buttons'>;
// Keep small analog motion, discard centre drift and emit just one event per press.
export class Controller {
  private previous = new Set<number>();
  sample(pad?: PadState | null) {
    const axis = (index: number) => {
      const x = pad?.axes[index] ?? 0;
      return (Math.sign(x) * Math.max(0, Math.abs(x) - 0.16)) / 0.84;
    };
    const pressed = new Set<number>();
    pad?.buttons.forEach((b, i) => {
      if (b.pressed) pressed.add(i);
    });
    const edge = (n: number) => pressed.has(n) && !this.previous.has(n);
    const result = {
      x: axis(0) + Number(pressed.has(15)) - Number(pressed.has(14)),
      z: axis(1) + Number(pressed.has(13)) - Number(pressed.has(12)),
      look: axis(2),
      pitch: axis(3),
      jump: edge(0),
      action: edge(2) || edge(7),
      wave: edge(3),
      zoom: Number(pressed.has(4)) - Number(pressed.has(5)),
    };
    this.previous = pressed;
    return result;
  }
}

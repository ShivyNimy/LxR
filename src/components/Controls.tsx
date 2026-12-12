import { useApp } from '../client';
export function Controls() {
  const { state, mutate } = useApp();
  const p = state.preferences;
  return (
    <section className="panel stack">
      <h3>Controls</h3>
      <form
        className="stack"
        key={[p.buttons, p.sensitivity, p.showTouch, p.leftHanded].join(':')}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          mutate(
            '/preferences',
            {
              showTouch: f.has('showTouch'),
              leftHanded: f.has('leftHanded'),
              buttons: Number(f.get('buttons')),
              sensitivity: Number(f.get('sensitivity')),
            },
            'Controls saved',
          );
        }}
      >
        <label className="row">
          <input type="checkbox" name="showTouch" defaultChecked={p.showTouch} />
          Always show touch controls
        </label>
        <label className="row">
          <input type="checkbox" name="leftHanded" defaultChecked={p.leftHanded} />
          Move the joystick to the right
        </label>
        <label>
          Touch control size (%)
          <input name="buttons" type="number" min="75" max="150" defaultValue={p.buttons} required />
        </label>
        <label>
          Camera sensitivity (0.3 – 3)
          <input
            name="sensitivity"
            type="number"
            min="0.3"
            max="3"
            step=".1"
            defaultValue={p.sensitivity}
            required
          />
        </label>
        <small>
          Standard controller: left stick or D-pad to move, right stick to look, bumpers to zoom. A jumps, X
          or right trigger interacts and Y waves.
        </small>
        <button className="btn">Save controls</button>
      </form>
    </section>
  );
}

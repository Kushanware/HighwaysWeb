import { listRoadPresets } from '../road/catalogue.js';
import { MAX_LANES_PER_DIRECTION } from '../road/crossSection.js';

/**
 * Compact floating Road Property Inspector pill shown when a logical road is selected.
 * Delegates every edit through caller callbacks so all mutations stay undoable via CommandHistory.
 */
export class RoadInspector {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.cb = callbacks;
    this.road = null;

    this._renderShell();
    this.hide();
  }

  _renderShell() {
    const presetOptions = listRoadPresets()
      .map((p) => `<option value="${p.id}">${p.label}</option>`)
      .join('');

    this.container.innerHTML = `
      <div class="insp-head">
        <strong id="insp-id">road</strong>
        <span id="insp-dir" class="insp-badge">Two-way</span>
        <button id="insp-close" class="insp-x" title="Close inspector">×</button>
      </div>
      <div class="insp-stats">
        <span id="insp-len">0 m</span>
        <span id="insp-cost">$0</span>
        <span id="insp-width">0 m wide</span>
      </div>
      <label class="insp-row">
        <span>Preset</span>
        <select id="insp-type">${presetOptions}</select>
      </label>
      <div class="insp-lanes">
        <div class="insp-stepper">
          <span>Fwd →</span>
          <div>
            <button id="insp-fwd-dec" title="Remove forward lane">−</button>
            <b id="insp-fwd-val">1</b>
            <button id="insp-fwd-inc" title="Add forward lane">+</button>
          </div>
        </div>
        <div class="insp-stepper">
          <span>Rev ←</span>
          <div>
            <button id="insp-rev-dec" title="Remove reverse lane">−</button>
            <b id="insp-rev-val">1</b>
            <button id="insp-rev-inc" title="Add reverse lane">+</button>
          </div>
        </div>
      </div>
      <div class="insp-actions">
        <button id="insp-flip" title="Flip road direction">⇄ Flip</button>
        <button id="insp-split" title="Split road at midpoint">✂ Split</button>
        <button id="insp-join" title="Join with compatible adjacent road">⛓ Join</button>
        <button id="insp-parallel" title="Create parallel offset road">‖ Parallel</button>
        <button id="insp-delete" class="danger" title="Delete selected road">Delete</button>
      </div>
    `;

    this.elId = this.container.querySelector('#insp-id');
    this.elDir = this.container.querySelector('#insp-dir');
    this.elLen = this.container.querySelector('#insp-len');
    this.elCost = this.container.querySelector('#insp-cost');
    this.elWidth = this.container.querySelector('#insp-width');
    this.elType = this.container.querySelector('#insp-type');
    this.elFwdVal = this.container.querySelector('#insp-fwd-val');
    this.elRevVal = this.container.querySelector('#insp-rev-val');
    this.btnFwdDec = this.container.querySelector('#insp-fwd-dec');
    this.btnFwdInc = this.container.querySelector('#insp-fwd-inc');
    this.btnRevDec = this.container.querySelector('#insp-rev-dec');
    this.btnRevInc = this.container.querySelector('#insp-rev-inc');
    this.btnJoin = this.container.querySelector('#insp-join');

    this.container.querySelector('#insp-close').onclick = () => this.cb.onClose?.();
    this.elType.onchange = () => {
      if (!this.road) return;
      this.cb.onChangeProperties?.(this.road.id, { type: this.elType.value });
    };

    this.btnFwdDec.onclick = () => this._stepLanes('forwardLanes', -1);
    this.btnFwdInc.onclick = () => this._stepLanes('forwardLanes', +1);
    this.btnRevDec.onclick = () => this._stepLanes('reverseLanes', -1);
    this.btnRevInc.onclick = () => this._stepLanes('reverseLanes', +1);

    this.container.querySelector('#insp-flip').onclick = () => {
      if (this.road) this.cb.onFlip?.(this.road.id);
    };
    this.container.querySelector('#insp-split').onclick = () => {
      if (this.road) this.cb.onSplit?.(this.road.id);
    };
    this.btnJoin.onclick = () => {
      if (this.road) this.cb.onJoin?.(this.road.id);
    };
    this.container.querySelector('#insp-parallel').onclick = () => {
      if (this.road) this.cb.onParallel?.(this.road.id);
    };
    this.container.querySelector('#insp-delete').onclick = () => {
      if (this.road) this.cb.onDelete?.(this.road.id);
    };
  }

  _stepLanes(field, delta) {
    if (!this.road) return;
    const nextFwd =
      field === 'forwardLanes'
        ? Math.max(0, Math.min(MAX_LANES_PER_DIRECTION, this.road.forwardLanes + delta))
        : this.road.forwardLanes;
    const nextRev =
      field === 'reverseLanes'
        ? Math.max(0, Math.min(MAX_LANES_PER_DIRECTION, this.road.reverseLanes + delta))
        : this.road.reverseLanes;
    if (nextFwd + nextRev < 1) return;
    this.cb.onChangeProperties?.(this.road.id, {
      forwardLanes: nextFwd,
      reverseLanes: nextRev,
    });
  }

  update(road, { canJoin = false } = {}) {
    this.road = road || null;
    if (!road) {
      this.hide();
      return;
    }

    const cs = road.crossSection;
    this.elId.textContent = road.id;
    this.elType.value = road.type;
    this.elLen.textContent = `${Math.round(road.length)} m`;
    this.elCost.textContent = `$${Math.round(road.cost).toLocaleString('en-US')}`;
    this.elWidth.textContent = `${(cs?.totalWidth ?? 0).toFixed(1)} m wide`;

    const fwd = road.forwardLanes ?? 1;
    const rev = road.reverseLanes ?? 1;
    this.elFwdVal.textContent = String(fwd);
    this.elRevVal.textContent = String(rev);

    this.btnFwdDec.disabled = fwd <= 0 || fwd + rev <= 1;
    this.btnFwdInc.disabled = fwd >= MAX_LANES_PER_DIRECTION;
    this.btnRevDec.disabled = rev <= 0 || fwd + rev <= 1;
    this.btnRevInc.disabled = rev >= MAX_LANES_PER_DIRECTION;
    this.btnJoin.disabled = !canJoin;

    const dirText =
      fwd > 0 && rev > 0
        ? fwd === rev
          ? 'Two-way'
          : `Asym ${fwd}+${rev}`
        : fwd > 0
          ? 'One-way →'
          : 'One-way ←';
    this.elDir.textContent = dirText;
    this.elDir.dataset.mode = fwd === 0 || rev === 0 ? 'oneway' : fwd !== rev ? 'asym' : 'twoway';

    this.container.hidden = false;
  }

  hide() {
    this.road = null;
    this.container.hidden = true;
  }
}

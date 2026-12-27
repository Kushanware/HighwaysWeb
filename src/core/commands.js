/**
 * Transactional command history supporting atomic execute/undo/redo.
 * Commands must expose `{ label?, execute(): boolean, undo(): void }`.
 * No-op or failed commands (returning `false`) never pollute the undo stack
 * and never discard the redo stack.
 */
export class CommandHistory {
  constructor({ maxDepth = 40 } = {}) {
    this.maxDepth = maxDepth;
    this.undoStack = [];
    this.redoStack = [];
  }

  execute(command) {
    if (!command || typeof command.execute !== 'function' || typeof command.undo !== 'function') {
      return false;
    }
    const applied = command.execute();
    if (!applied) return false;

    this.undoStack.push(command);
    if (this.undoStack.length > this.maxDepth) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    return true;
  }

  undo() {
    if (!this.undoStack.length) return false;
    const command = this.undoStack.pop();
    command.undo();
    this.redoStack.push(command);
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    const command = this.redoStack.pop();
    command.execute();
    this.undoStack.push(command);
    return true;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }
}

/**
 * Helper constructing a snapshot-backed command over a RoadNetwork-compatible store.
 */
export function createSnapshotCommand(label, captureFn, applyFn, mutateFn) {
  let before = null;
  let after = null;

  return {
    label,
    execute() {
      if (after !== null) {
        applyFn(after);
        return true;
      }
      before = captureFn();
      const result = mutateFn();
      if (!result) return false;
      after = captureFn();
      return true;
    },
    undo() {
      if (before !== null) applyFn(before);
    },
  };
}

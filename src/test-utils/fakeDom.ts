import { vi } from 'vitest';

export class FakeClassList {
  private readonly classes = new Set<string>();

  public setFromString(value: string): void {
    this.classes.clear();
    for (const token of value.split(/\s+/)) {
      if (token) {
        this.classes.add(token);
      }
    }
  }

  public toString(): string {
    return Array.from(this.classes).join(' ');
  }

  public add(...tokens: string[]): void {
    for (const token of tokens) {
      this.classes.add(token);
    }
  }

  public remove(...tokens: string[]): void {
    for (const token of tokens) {
      this.classes.delete(token);
    }
  }

  public toggle(token: string, force?: boolean): boolean {
    if (force === true) {
      this.classes.add(token);
      return true;
    }
    if (force === false) {
      this.classes.delete(token);
      return false;
    }
    if (this.classes.has(token)) {
      this.classes.delete(token);
      return false;
    }
    this.classes.add(token);
    return true;
  }

  public contains(token: string): boolean {
    return this.classes.has(token);
  }
}

export interface FakeStyle extends Record<string, unknown> {
  setProperty(name: string, value: string): void;
  getPropertyValue(name: string): string;
}

function createFakeStyle(): FakeStyle {
  const customProps = new Map<string, string>();
  const style: FakeStyle = {
    setProperty(name: string, value: string): void {
      customProps.set(name, value);
      style[name] = value;
    },
    getPropertyValue(name: string): string {
      return customProps.get(name) ?? (typeof style[name] === 'string' ? style[name] : '');
    },
  };
  return style;
}

interface ListenerRecord {
  readonly fn: (event?: unknown) => void;
  readonly capture: boolean;
}

function matchesSimpleSelector(el: FakeElement, selector: string): boolean {
  const trimmed = selector.trim();
  if (trimmed.startsWith('.')) {
    return el.classList.contains(trimmed.slice(1));
  }
  if (trimmed.startsWith('#')) {
    return el.getAttribute('id') === trimmed.slice(1);
  }
  return el.tagName === trimmed.toUpperCase();
}

export class FakeDocumentFragment {
  public readonly isFragment = true;
  public readonly children: FakeElement[] = [];

  public appendChild(child: FakeElement): FakeElement {
    this.children.push(child);
    return child;
  }
}

export class FakeElement {
  public readonly tagName: string;
  public readonly classList = new FakeClassList();
  public readonly style: FakeStyle = createFakeStyle();
  public readonly children: FakeElement[] = [];
  public parentElement: FakeElement | null = null;
  public ownerDocumentRef: FakeDocument | null = null;
  public textContent = '';
  public type = '';
  public id = '';
  public offsetWidth = 100;
  public offsetTop = 0;
  public offsetHeight = 100;
  public clientWidth = 1280;
  public clientHeight = 720;
  public scrollTop = 0;

  private readonly attrs = new Map<string, string>();
  private readonly listeners = new Map<string, ListenerRecord[]>();
  private rawHtml = '';

  public constructor(tagName: string, ownerDoc: FakeDocument | null = null) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocumentRef = ownerDoc;
  }

  public get className(): string {
    return this.classList.toString();
  }

  public set className(value: string) {
    this.classList.setFromString(value);
  }

  public get innerHTML(): string {
    return this.rawHtml;
  }

  public set innerHTML(value: string) {
    this.rawHtml = value;
    for (const child of this.children) {
      child.parentElement = null;
    }
    this.children.length = 0;
  }

  public appendChild<T extends FakeElement | FakeDocumentFragment>(child: T): T {
    if ('isFragment' in child && child.isFragment) {
      for (const fragChild of child.children) {
        fragChild.parentElement = this;
        this.children.push(fragChild);
      }
      child.children.length = 0;
      return child;
    }
    const el = child as FakeElement;
    el.parentElement = this;
    this.children.push(el);
    return child;
  }

  public setAttribute(name: string, value: string): void {
    if (name === 'id') {
      this.id = value;
    }
    this.attrs.set(name, value);
  }

  public getAttribute(name: string): string | null {
    if (name === 'id' && this.id) {
      return this.id;
    }
    return this.attrs.get(name) ?? null;
  }

  public removeAttribute(name: string): void {
    if (name === 'id') {
      this.id = '';
    }
    this.attrs.delete(name);
  }

  public contains(node: unknown): boolean {
    let cur = node as FakeElement | null;
    while (cur) {
      if (cur === this) {
        return true;
      }
      cur = cur.parentElement ?? null;
    }
    return false;
  }

  public closest(selector: string): FakeElement | null {
    if (matchesSimpleSelector(this, selector)) {
      return this;
    }
    let cur = this.parentElement;
    while (cur) {
      if (matchesSimpleSelector(cur, selector)) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  public focus(): void {
    if (this.ownerDocumentRef) {
      this.ownerDocumentRef.activeElement = this;
    }
  }

  public blur(): void {
    if (this.ownerDocumentRef && this.ownerDocumentRef.activeElement === this) {
      this.ownerDocumentRef.activeElement = null;
    }
  }

  public addEventListener(
    event: string,
    listener: (event?: unknown) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this.listeners.get(event) ?? [];
    list.push({ fn: listener, capture });
    this.listeners.set(event, list);
  }

  public removeEventListener(
    event: string,
    listener: (event?: unknown) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this.listeners.get(event);
    if (!list) {
      return;
    }
    const idx = list.findIndex((item) => item.fn === listener && item.capture === capture);
    if (idx !== -1) {
      list.splice(idx, 1);
    }
  }

  public getListenerCount(event?: string): number {
    if (event) {
      return this.listeners.get(event)?.length ?? 0;
    }
    let total = 0;
    for (const list of this.listeners.values()) {
      total += list.length;
    }
    return total;
  }

  public invokeDirectListeners(event: string, capture: boolean, payload: unknown): void {
    const list = this.listeners.get(event);
    if (!list) {
      return;
    }
    for (const rec of [...list]) {
      if (rec.capture === capture) {
        rec.fn(payload);
      }
    }
  }

  /**
   * Dispatches an event with realistic capture -> target -> bubble propagation
   * through ancestors and ownerDocument.
   */
  public trigger(event: string, payload: Record<string, unknown> = {}): {
    readonly defaultPrevented: boolean;
    readonly propagationStopped: boolean;
  } {
    let propagationStopped = false;
    let defaultPrevented = false;
    const origStop =
      typeof payload['stopPropagation'] === 'function'
        ? (payload['stopPropagation'] as () => void)
        : null;
    const origPrevent =
      typeof payload['preventDefault'] === 'function'
        ? (payload['preventDefault'] as () => void)
        : null;

    const eventObj: Record<string, unknown> = {
      type: event,
      target: this,
      currentTarget: this,
      ...payload,
      stopPropagation: () => {
        propagationStopped = true;
        origStop?.();
      },
      preventDefault: () => {
        defaultPrevented = true;
        origPrevent?.();
      },
    };

    const ancestors: FakeElement[] = [this];
    let cur = this.parentElement;
    while (cur) {
      ancestors.push(cur);
      cur = cur.parentElement;
    }
    ancestors.reverse();

    // Capture phase: document -> ancestors (excluding target)
    if (this.ownerDocumentRef) {
      this.ownerDocumentRef.invokeListeners(event, true, eventObj);
    }
    for (let i = 0; i < ancestors.length - 1; i += 1) {
      if (propagationStopped) {
        break;
      }
      const node = ancestors[i]!;
      eventObj['currentTarget'] = node;
      node.invokeDirectListeners(event, true, eventObj);
    }

    // Target phase
    if (!propagationStopped) {
      eventObj['currentTarget'] = this;
      this.invokeDirectListeners(event, true, eventObj);
      this.invokeDirectListeners(event, false, eventObj);
    }

    // Bubble phase: ancestors -> document
    for (let i = ancestors.length - 2; i >= 0; i -= 1) {
      if (propagationStopped) {
        break;
      }
      const node = ancestors[i]!;
      eventObj['currentTarget'] = node;
      node.invokeDirectListeners(event, false, eventObj);
    }
    if (!propagationStopped && this.ownerDocumentRef) {
      this.ownerDocumentRef.invokeListeners(event, false, eventObj);
    }

    return { defaultPrevented, propagationStopped };
  }
}

export class FakeDocument {
  public readonly head: FakeElement;
  public activeElement: FakeElement | null = null;
  public hidden = false;

  private readonly listeners = new Map<string, ListenerRecord[]>();

  public constructor() {
    this.head = new FakeElement('head', this);
  }

  public createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }

  public createDocumentFragment(): FakeDocumentFragment {
    return new FakeDocumentFragment();
  }

  public getElementById(): null {
    return null;
  }

  public addEventListener(
    event: string,
    listener: (event?: unknown) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this.listeners.get(event) ?? [];
    list.push({ fn: listener, capture });
    this.listeners.set(event, list);
  }

  public removeEventListener(
    event: string,
    listener: (event?: unknown) => void,
    options?: boolean | { capture?: boolean },
  ): void {
    const capture = typeof options === 'boolean' ? options : Boolean(options?.capture);
    const list = this.listeners.get(event);
    if (!list) {
      return;
    }
    const idx = list.findIndex((item) => item.fn === listener && item.capture === capture);
    if (idx !== -1) {
      list.splice(idx, 1);
    }
  }

  public invokeListeners(event: string, capture: boolean, payload: unknown): void {
    const list = this.listeners.get(event);
    if (!list) {
      return;
    }
    for (const rec of [...list]) {
      if (rec.capture === capture) {
        rec.fn(payload);
      }
    }
  }

  public dispatchEvent(event: string, payload: Record<string, unknown> = {}): void {
    this.invokeListeners(event, true, payload);
    this.invokeListeners(event, false, payload);
  }

  public getListenerCount(event?: string): number {
    if (event) {
      return this.listeners.get(event)?.length ?? 0;
    }
    let total = 0;
    for (const list of this.listeners.values()) {
      total += list.length;
    }
    return total;
  }
}

export function findAll(
  root: FakeElement,
  predicate: (el: FakeElement) => boolean,
): FakeElement[] {
  const results: FakeElement[] = [];
  const visit = (node: FakeElement): void => {
    if (predicate(node)) {
      results.push(node);
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  visit(root);
  return results;
}

export interface FakeBrowserEnvOptions {
  readonly reducedMotion?: boolean;
  readonly omitRaf?: boolean;
  readonly initialAudioState?: 'running' | 'suspended';
  readonly innerWidth?: number;
  readonly innerHeight?: number;
  readonly userAgent?: string;
}

export interface TestDomEnv {
  readonly root: FakeElement;
  readonly doc: FakeDocument;
  readonly win: Record<string, unknown>;
  readonly startedOscillators: number[];
  readonly storageMap: Map<string, string>;
  readonly dispatchWindowEvent: (type: string, payload?: Record<string, unknown>) => void;
  readonly dispatchKeyDown: (event: Record<string, unknown>) => void;
  readonly dispatchResize: (width?: number, height?: number) => void;
  readonly flushAnimationFrames: (timestampMs: number) => void;
  readonly getPendingRafCount: () => number;
  readonly getWindowListenerCount: (type?: string) => number;
}

export function installFakeBrowserEnv(options: FakeBrowserEnvOptions = {}): TestDomEnv {
  const doc = new FakeDocument();
  const winListeners = new Map<string, Set<(event?: unknown) => void>>();
  const storageMap = new Map<string, string>();
  const startedOscillators: number[] = [];
  const rafQueue = new Map<number, (timestamp: number) => void>();
  let nextRafId = 1;
  let audioState: string = options.initialAudioState ?? 'running';

  class FakeAudioContext {
    public readonly currentTime = 0;
    public readonly destination = {};

    public get state(): string {
      return audioState;
    }

    public createOscillator(): {
      type: string;
      onended: (() => void) | null;
      frequency: {
        setValueAtTime: (val: number) => void;
        exponentialRampToValueAtTime: () => void;
        linearRampToValueAtTime: () => void;
      };
      connect: () => void;
      disconnect: () => void;
      start: () => void;
      stop: () => void;
    } {
      return {
        type: 'sine',
        onended: null,
        frequency: {
          setValueAtTime: (val: number) => {
            startedOscillators.push(val);
          },
          exponentialRampToValueAtTime: () => undefined,
          linearRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        disconnect: () => undefined,
        start: () => undefined,
        stop: () => undefined,
      };
    }

    public createGain(): {
      gain: {
        setValueAtTime: () => void;
        exponentialRampToValueAtTime: () => void;
        linearRampToValueAtTime: () => void;
      };
      connect: () => void;
      disconnect: () => void;
    } {
      return {
        gain: {
          setValueAtTime: () => undefined,
          exponentialRampToValueAtTime: () => undefined,
          linearRampToValueAtTime: () => undefined,
        },
        connect: () => undefined,
        disconnect: () => undefined,
      };
    }

    public resume(): Promise<void> {
      audioState = 'running';
      return Promise.resolve();
    }

    public close(): Promise<void> {
      audioState = 'closed';
      return Promise.resolve();
    }
  }

  const fakeWindow: Record<string, unknown> = {
    innerWidth: options.innerWidth ?? 1280,
    innerHeight: options.innerHeight ?? 720,
    location: { search: '' },
    navigator: { userAgent: options.userAgent ?? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
    localStorage: {
      getItem: (key: string): string | null => storageMap.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        storageMap.set(key, value);
      },
    },
    AudioContext: FakeAudioContext,
    matchMedia: (query: string) => ({
      matches:
        query.includes('prefers-reduced-motion: reduce') && Boolean(options.reducedMotion),
      media: query,
    }),
    addEventListener: (type: string, listener: (event?: unknown) => void): void => {
      const set = winListeners.get(type) ?? new Set<(event?: unknown) => void>();
      set.add(listener);
      winListeners.set(type, set);
    },
    removeEventListener: (type: string, listener: (event?: unknown) => void): void => {
      winListeners.get(type)?.delete(listener);
    },
    setInterval: (): number => 1,
    clearInterval: (): void => undefined,
    close: vi.fn(),
  };

  if (!options.omitRaf) {
    fakeWindow['requestAnimationFrame'] = (cb: (ts: number) => void): number => {
      const id = nextRafId;
      nextRafId += 1;
      rafQueue.set(id, cb);
      return id;
    };
    fakeWindow['cancelAnimationFrame'] = (id: number): void => {
      rafQueue.delete(id);
    };
  }

  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', fakeWindow);
  if (options.userAgent !== undefined) {
    vi.stubGlobal('navigator', { userAgent: options.userAgent, maxTouchPoints: 0 });
  }

  const root = doc.createElement('div');

  const dispatchWindowEvent = (type: string, payload: Record<string, unknown> = {}): void => {
    const set = winListeners.get(type);
    if (!set) {
      return;
    }
    for (const listener of [...set]) {
      listener(payload);
    }
  };

  return {
    root,
    doc,
    win: fakeWindow,
    startedOscillators,
    storageMap,
    dispatchWindowEvent,
    dispatchKeyDown: (event) => {
      dispatchWindowEvent('keydown', event);
    },
    dispatchResize: (width, height) => {
      if (width !== undefined) {
        fakeWindow['innerWidth'] = width;
      }
      if (height !== undefined) {
        fakeWindow['innerHeight'] = height;
      }
      dispatchWindowEvent('resize');
      // Also flush any coalesced rAF resize handler
      const callbacks = Array.from(rafQueue.entries());
      rafQueue.clear();
      for (const [, cb] of callbacks) {
        cb(16);
      }
    },
    flushAnimationFrames: (timestampMs: number) => {
      const callbacks = Array.from(rafQueue.entries());
      rafQueue.clear();
      for (const [, cb] of callbacks) {
        cb(timestampMs);
      }
    },
    getPendingRafCount: () => rafQueue.size,
    getWindowListenerCount: (type?: string) => {
      if (type) {
        return winListeners.get(type)?.size ?? 0;
      }
      let total = 0;
      for (const set of winListeners.values()) {
        total += set.size;
      }
      return total;
    },
  };
}

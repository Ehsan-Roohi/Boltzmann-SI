/** What every chapter has to provide: texts for three levels, a tour, instruments, and one frame of its scene. */
import type * as THREE from 'three';
import type { App } from './app';
import type { Pose } from '../engine/rig';
import type { Plot } from '../ui/plot';

export type Level = 1 | 2 | 3;
export type ParticleKind = 'molecule' | 'simulator' | 'dot' | 'illustration' | 'room';
export interface Badge {
  kind: ParticleKind;
  text: string;
}
export interface TourStep {
  say: string;
  do?: () => void;
  pose?: Pose;
  time?: number;
}
/** One step of an explanation: a few sentences and the state of the scene that belongs to them. */
export interface Step {
  title: string;
  /** plain words, shown at every level */
  say: string;
  /** added for undergraduates and graduates: symbols and formulas */
  more?: string;
  /** added for graduates: assumptions, limits, details */
  deep?: string;
  advancedNote?: AdvancedNote | AdvancedNote[];
  do?: () => void;
  pose?: Pose;
  time?: number;
}
/** One subject of a chapter, explained in a few steps beside the scene. */
export interface AdvancedNote {
  title: string;
  text: string;
  illustration?: () => HTMLElement;
  relatedNote?: { id: string; topic: string; step: number; label: string };
}

export interface Topic {
  id: string;
  /** heading of the explanation */
  title: string;
  /** short name in lists */
  name: string;
  steps: Step[];
}
export interface Transport {
  playing: () => boolean;
  toggle: () => void;
  step?: () => void;
  stepTitle?: string;
  back?: () => void;
  backTitle?: string;
  showRate?: () => boolean;
  rate?: { min: number; max: number; get: () => number; set: (v: number) => void; label: (v: number) => string };
  clock?: () => string;
}
type V3 = [number, number, number];
/** The region of a scene that can be cut into slices and pulled apart, in scene units. */
export interface Region {
  min: V3;
  max: V3;
  /** cells per axis in the exploded view */ n?: V3;
  /** boxes that receive a frame; default is the region itself */ boxes?: { min: V3; max: V3 }[];
  /** length of one scene unit */ unit?: { per: number; name: string };
  pull?: string;
}
export interface DataTable {
  name: string;
  columns: string[];
  rows: (number | string)[][];
}

/** One chapter. All chapters share the renderer, the camera, the molecules and the interface. */
export abstract class Chapter {
  abstract readonly id: string;
  abstract readonly title: string;
  /** short name on the chapter path */
  abstract readonly short: string;
  abstract readonly blurb: string;
  /** text for the three levels; paragraphs are separated by blank lines, equations use $$ */
  abstract readonly story: Record<Level, string>;
  /** show only the first paragraph beside the scene until the reader asks for the rest */
  readonly compact: boolean = false;
  /** the camera sits inside the gas, so distances stay the same on a small screen */
  readonly immersed: boolean = false;
  /** width in CSS pixels kept free of the scene centre on the left */
  lead = 150;
  badge: Badge = { kind: 'molecule', text: '' };
  transport: Transport | null = null;
  tour: TourStep[] = [];
  /** the explanations beside the scene; a chapter without them shows its story */
  topics: Topic[] = [];
  /** headings for the list of topics, with the topics below them */
  groups: [string, string[]][] | null = null;
  /** width and height in scene units that must fit into the free part of the window, seen from the distance dist */
  frame3: { w: number; h: number; dist: number } | null = null;
  plots: Plot[] = [];
  constructor(protected app: App) {}
  abstract enter(root: THREE.Group, panel: HTMLElement): void | Promise<void>;
  abstract frame(dt: number, t: number): void;
  exit(): void {}
  reset(): void {}
  onLevel(_l: Level): void {}
  /** The reader has opened a topic or a step of it. */
  onTopic(_id: string, _step: number, _changed: boolean): void {}
  onQuality(): void {
    this.reset();
  }
  /** hash after the chapter name is not used; parameters are exported here instead */
  /** What can be sliced and pulled apart at this moment. */
  region(): Region | null {
    return null;
  }
  /** A chapter that pulls its scene apart in its own way takes the slider over by returning true. */
  onPull(_v: number): boolean {
    return false;
  }
  parameters(): Record<string, number | string | boolean> {
    return {};
  }
  tables(): DataTable[] {
    return this.plots.map((p) => p.table()).filter((t) => t.rows.length > 0);
  }
}

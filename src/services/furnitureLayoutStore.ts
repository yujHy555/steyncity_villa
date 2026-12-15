export type FurnitureKind = 'sofa' | 'dining' | 'lounger' | 'bed' | 'chair';

export interface FurnitureLayoutItem {
  id: string;
  label: string;
  shortLabel: string;
  kind: FurnitureKind;
  level: 1 | 2;
  /** World X in metres (synced 1:1 with Three.js scene) */
  x: number;
  /** World Z in metres (synced 1:1 with Three.js scene) */
  z: number;
  /** Rotation around Y in radians */
  rotY: number;
  /** Footprint width (X) in metres */
  w: number;
  /** Footprint depth (Z) in metres */
  d: number;
}

export const DEFAULT_FURNITURE_LAYOUT: FurnitureLayoutItem[] = [
  // Ground Floor (Level 1)
  { id: 'sofa-west', label: 'West Lounge Sofa & Table', shortLabel: 'W. SOFA', kind: 'sofa', level: 1, x: -4.6, z: 1.8, rotY: 0, w: 2.35, d: 1.55 },
  { id: 'sofa-atrium', label: 'Central Atrium Sofa', shortLabel: 'ATRIUM SOFA', kind: 'sofa', level: 1, x: 0.0, z: 0.15, rotY: 0, w: 2.8, d: 0.92 },
  { id: 'sofa-east', label: 'East Family Sofa', shortLabel: 'E. SOFA', kind: 'sofa', level: 1, x: 4.4, z: 1.85, rotY: 0, w: 2.4, d: 0.92 },
  { id: 'dining-courtyard', label: 'Alfresco Dining Set', shortLabel: 'DINING', kind: 'dining', level: 1, x: 0.0, z: 4.25, rotY: 0, w: 2.85, d: 1.75 },
  { id: 'lounger-left', label: 'Pool Lounger (West)', shortLabel: 'LOUNGER 1', kind: 'lounger', level: 1, x: 3.55, z: 4.7, rotY: 0, w: 0.78, d: 1.82 },
  { id: 'lounger-right', label: 'Pool Lounger (East)', shortLabel: 'LOUNGER 2', kind: 'lounger', level: 1, x: 5.25, z: 4.7, rotY: 0, w: 0.78, d: 1.82 },
  { id: 'bed-guest-gf', label: 'Guest Bedroom King Bed (GF)', shortLabel: 'GUEST BED', kind: 'bed', level: 1, x: 5.2, z: -2.85, rotY: 0, w: 1.95, d: 2.15 },
  // First Floor (Level 2)
  { id: 'bed-master-l2', label: 'Master Suite King Bed', shortLabel: 'MASTER BED', kind: 'bed', level: 2, x: -4.88, z: -0.65, rotY: 0, w: 2.1, d: 2.2 },
  { id: 'bed-suite2-l2', label: 'Bedroom 2 Queen Bed', shortLabel: 'BED 2', kind: 'bed', level: 2, x: 4.88, z: 0.95, rotY: 0, w: 1.85, d: 2.1 },
  { id: 'bed-suite3-l2', label: 'Bedroom 3 Queen Bed', shortLabel: 'BED 3', kind: 'bed', level: 2, x: 4.88, z: -2.55, rotY: 0, w: 1.85, d: 2.1 },
  { id: 'chair-balcony-l2', label: 'Master Balcony Lounge Chair', shortLabel: 'CHAIR', kind: 'chair', level: 2, x: -5.8, z: 3.6, rotY: 0, w: 0.72, d: 0.72 },
];

type Listener = (items: FurnitureLayoutItem[]) => void;

class FurnitureLayoutStore {
  private items: FurnitureLayoutItem[] = DEFAULT_FURNITURE_LAYOUT.map((i) => ({ ...i }));
  private listeners = new Set<Listener>();

  getItems(): FurnitureLayoutItem[] {
    return this.items;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.items);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    for (const l of this.listeners) l(this.items);
  }

  updateItem(id: string, patch: Partial<Pick<FurnitureLayoutItem, 'x' | 'z' | 'rotY'>>) {
    this.items = this.items.map((item) => (item.id === id ? { ...item, ...patch } : item));
    this.emit();
  }

  rotateItem(id: string, deltaRad = Math.PI / 4) {
    this.items = this.items.map((item) =>
      item.id === id ? { ...item, rotY: (item.rotY + deltaRad) % (Math.PI * 2) } : item,
    );
    this.emit();
  }

  resetAll() {
    this.items = DEFAULT_FURNITURE_LAYOUT.map((i) => ({ ...i }));
    this.emit();
  }
}

export const furnitureLayoutStore = new FurnitureLayoutStore();

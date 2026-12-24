// The classic-script globals the adventure reads (public/ui/ui.js, core.js, adventure.js), beside src/game/globals.d.ts.
/* eslint-disable @typescript-eslint/no-explicit-any */
export {};
declare global {
  function setScene(s: any): void;
  const profileName: () => string;
  const profileAvatar: () => string;
  const avatarSprite: (id: string) => string;
  interface Window {
    /** public/ui/adventure.js: the classic-shaped scene and its UI (dialogue, HUD, menus, the fight wrapper) */
    AdventureScene?: any;
    ADVUI?: any;
    /** while an adventure fight loads and runs: the trainer each side shows (src/battle/trainer.ts trainerFor); '' for none */
    ADV_TRAINERS?: { you: string; foe: string } | null;
    /** public/ui/touch.js: on once the screen is touched; sx / sy its left stick, h its buttons by pad name */
    TOUCH?: { on: boolean; sx: number; sy: number; h: Record<string, boolean> };
  }
}

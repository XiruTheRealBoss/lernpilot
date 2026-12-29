import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { profileStorage } from '../../infrastructure/profileStorage';
import type { NoticeLabel } from '../../shared/contracts/alex';

interface AlexState {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  /** The student's own choice per notice. It always wins over rules and model. */
  corrections: Record<string, NoticeLabel>;
  correct: (noticeId: string, label: NoticeLabel) => void;
}

/** Stays on this device, separate per demo profile, and is removed with the profile's data. */
export const useAlexStore = create<AlexState>()(persist((set) => ({
  enabled: true,
  setEnabled: (enabled) => set({ enabled }),
  corrections: {},
  correct: (noticeId, label) => set((s) => ({ corrections: { ...s.corrections, [noticeId]: label } })),
}), {
  name: 'alex',
  storage: createJSONStorage(() => profileStorage),
  partialize: (s) => ({ enabled: s.enabled, corrections: s.corrections }),
}));

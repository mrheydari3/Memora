import { create } from 'zustand';

/**
 * PWA install state.
 *
 * `installed` is the current display mode, not a remembered past install.
 * `deferredPrompt` is the browser's live install offer; when it is null this
 * build must not pretend an install button is available.
 */
type InstallStore = {
  deferredPrompt: Event | null;
  installed: boolean;
  iosSafari: boolean;
  hintDismissed: boolean;
  setDeferredPrompt: (event: Event) => void;
  promptInstall: () => Promise<boolean>;
  setInstalled: (value: boolean) => void;
  setIosSafari: (value: boolean) => void;
  setHintDismissed: (value: boolean) => void;
};

export const useInstallStore = create<InstallStore>((set, get) => ({
  deferredPrompt: null,
  installed: false,
  iosSafari: false,
  hintDismissed: false,

  setDeferredPrompt: (event) => {
    event.preventDefault();
    set({ deferredPrompt: event });
  },

  promptInstall: async () => {
    const prompt = get().deferredPrompt as
      | (Event & { prompt?: () => Promise<void>; userChoice?: Promise<{ outcome?: string }> })
      | null;
    if (!prompt?.prompt) return false;
    try {
      await prompt.prompt();
      const result = await prompt.userChoice;
      const accepted = result?.outcome === 'accepted';
      if (accepted) set({ installed: true, deferredPrompt: null });
      else set({ deferredPrompt: null });
      return accepted;
    } catch {
      return false;
    }
  },

  setInstalled: (value) =>
    set(value ? { installed: true, deferredPrompt: null } : { installed: false }),
  setIosSafari: (value) => set({ iosSafari: value }),
  setHintDismissed: (value) => set({ hintDismissed: value }),
}));

type BirthDateListener = () => void;

/** Opens the "Add your date of birth" dialog (components/safety/BirthDatePromptModal.tsx) for a switch to Regular. */
export class BirthDatePromptService {
  private static instance: BirthDatePromptService;
  private readonly listeners = new Set<BirthDateListener>();

  private constructor() {}

  public static getInstance(): BirthDatePromptService {
    if (!BirthDatePromptService.instance) BirthDatePromptService.instance = new BirthDatePromptService();
    return BirthDatePromptService.instance;
  }

  public ask(): void {
    this.listeners.forEach((listener) => listener());
  }

  public subscribe(listener: BirthDateListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}

export const birthDatePromptService = BirthDatePromptService.getInstance();

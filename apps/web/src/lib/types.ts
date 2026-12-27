export type Question = {
  id: number; topic: string; level: string; text: string; options: string[]; answer: string;
  image: string | null; groupId: string; mine: boolean;
};
export const LEVELS = ['Mudah', 'Sedang', 'Sulit'];
export const LETTERS = ['A', 'B', 'C', 'D'];

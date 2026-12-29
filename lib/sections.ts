export const AI_SECTIONS = ['introduction', 'scope', 'approach', 'deliverables'] as const;
export const SECTIONS = [...AI_SECTIONS, 'next_steps'] as const;
export type SectionKey = (typeof SECTIONS)[number];
export type AiSectionKey = (typeof AI_SECTIONS)[number];
export type Sections = Record<SectionKey, string>;
export const SECTION_TITLES: Record<SectionKey, string> = {
  introduction: 'Introduction', scope: 'Project scope', approach: 'Recommended approach', deliverables: 'Deliverables', next_steps: 'Next steps',
};
export const EMPTY_SECTIONS: Sections = { introduction: '', scope: '', approach: '', deliverables: '', next_steps: '' };
/** Koya Talent's standard closing, from the proposal template. Not written by Claude. */
export const STANDARD_NEXT_STEPS =
  'If you are happy with this proposal, we will send over an agreement to formalize the engagement and start the project. You can reach us with any questions.\n\nLooking forward to working together.';
export const isSection = (s: unknown): s is SectionKey => SECTIONS.includes(s as SectionKey);
export const isAiSection = (s: unknown): s is AiSectionKey => AI_SECTIONS.includes(s as AiSectionKey);

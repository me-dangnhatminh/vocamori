/** NASA caption tracks are published with the corresponding videos at svs.gsfc.nasa.gov/10116/. */
export interface YouTubeRecommendation {
  id: string;
  title: string;
  channel: string;
  detail: string;
  transcriptPath?: string;
}
export const YOUTUBE_RECOMMENDATIONS: readonly YouTubeRecommendation[] = [
  {
    id: 'l_hKP_WhKi4',
    title: 'How Light Carries Information',
    channel: 'NASA/Goddard',
    detail: 'Space science · transcript ready',
    transcriptPath: '/lessons/nasa-how-light-carries-information.vtt',
  },
  {
    id: 'pcOxhdu5gh8',
    title: 'Creating a Black Hole',
    channel: 'NASA/Goddard',
    detail: 'Space science · transcript ready',
    transcriptPath: '/lessons/nasa-creating-a-black-hole.vtt',
  },
  {
    id: '46v8M4RsCzg',
    title: 'Why We Should Design Cities Like Disney',
    channel: 'TED',
    detail: 'Ideas · add transcript',
  },
  {
    id: 'wkjSBC-_bDA',
    title: 'How do you learn to speak a language?',
    channel: 'BBC Learning English',
    detail: 'Conversation · add transcript',
  },
  {
    id: 'we4KiShNjlA',
    title: 'Improving your memory',
    channel: 'BBC Learning English',
    detail: 'Listening · add transcript',
  },
];

export function youtubeThumbnail(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

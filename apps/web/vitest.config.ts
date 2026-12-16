import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    clearMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      reportsDirectory: '../../coverage/web',
      include: [
        'src/app/settings/page.ts',
        'src/features/learning-center/RecallDeckWorkspace.tsx',
        'src/features/learning-center/SavedSentencesLibrary.tsx',
        'src/features/learning-center/YouTubePlayer.tsx',
        'src/features/learning-center/reviews-server.ts',
        'src/features/vocabulary/server.ts',
      ],
    },
  },
});

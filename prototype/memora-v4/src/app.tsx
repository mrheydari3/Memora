/**
 * Route table and application shell.
 *
 * Hash routes give real deep links, browser back and refresh safety without a
 * router dependency. Every primary destination is a tab; every secondary
 * destination is a stack route with a back affordance; session routes render
 * without chrome.
 */

import { useEffect, useRef, useState } from 'react';
import { useApp } from './lib/store';
import { navigate, useRoute } from './lib/router';
import { AppBar, Dock, PageFooter, Rail } from './ui/shell';
import { Button, Pane, T } from './ui/core';
import { HomeScreen } from './screens/home';
import { LearnScreen, LevelScreen, LessonOverviewScreen, UnitScreen } from './screens/learn';
import { ReviewScreen } from './screens/review';
import { PracticeScreen } from './screens/practice';
import {
  AchievementsScreen,
  DifficultWordsScreen,
  MistakesScreen,
  ProfileScreen,
  ProgressScreen,
  SavedWordsScreen,
  StatisticsScreen,
  StreakScreen,
} from './screens/profile';
import { DictionaryScreen, WordDetailsScreen } from './screens/dictionary';
import { SessionScreen } from './screens/session';
import { ResultsScreen } from './screens/results';
import { OnboardingScreen } from './screens/onboarding';
import {
  AboutScreen,
  BackupScreen,
  LearningPreferencesScreen,
  OfflineScreen,
  PronunciationScreen,
  SettingsScreen,
} from './screens/settings';
import { GalleryScreen } from './screens/gallery';

function ResetRoute() {
  const { actions } = useApp();
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    actions.reset();
    navigate('/onboarding', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function NotFoundScreen() {
  return (
    <>
      <AppBar title="Not found" back />
      <div className="page page--stack">
        <Pane className="col gap-10">
          <T size="headline" as="h1">
            That screen does not exist
          </T>
          <T size="bodySm" tone="muted">
            The prototype has five primary destinations and their secondary pages. Check the route
            index in the handoff package.
          </T>
          <Button onClick={() => navigate('/home')}>Go to Home</Button>
        </Pane>
        <PageFooter />
      </div>
    </>
  );
}

export function App() {
  const { state } = useApp();
  const route = useRoute();
  const [announcement, setAnnouncement] = useState('');
  const segments = route.segments;
  const here = segments[0] ?? 'home';
  const isSession = here === 'session';

  useEffect(() => {
    if (!state.prefs.onboardingComplete && here !== 'onboarding' && here !== 'gallery') {
      navigate('/onboarding', { replace: true });
    }
  }, [state.prefs.onboardingComplete, here]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = String(state.prefs.reducedMotion);
  }, [state.prefs.reducedMotion]);

  useEffect(() => {
    const main = document.getElementById('main');
    main?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'auto' });
    setAnnouncement(`Navigated to ${here}`);
  }, [here, route.path]);

  let screen: React.ReactNode;

  switch (here) {
    case 'home':
      screen = <HomeScreen />;
      break;
    case 'learn':
      if (segments.length === 1) screen = <LearnScreen />;
      else if (segments.length === 2) screen = <LevelScreen code={segments[1]} />;
      else if (segments.length === 3) screen = <UnitScreen code={segments[1]} unitId={segments[2]} />;
      else
        screen = (
          <LessonOverviewScreen code={segments[1]} unitId={segments[2]} lessonId={segments[3]} />
        );
      break;
    case 'review':
      screen = <ReviewScreen />;
      break;
    case 'practice':
      screen = <PracticeScreen />;
      break;
    case 'profile':
      screen = <ProfileScreen />;
      break;
    case 'dictionary':
      screen = segments[1] ? <WordDetailsScreen wordId={segments[1]} /> : <DictionaryScreen />;
      break;
    case 'saved':
      screen = <SavedWordsScreen />;
      break;
    case 'difficult':
      screen = <DifficultWordsScreen />;
      break;
    case 'mistakes':
      screen = <MistakesScreen />;
      break;
    case 'statistics':
      screen = <StatisticsScreen />;
      break;
    case 'progress':
      screen = <ProgressScreen />;
      break;
    case 'achievements':
      screen = <AchievementsScreen />;
      break;
    case 'streak':
      screen = <StreakScreen />;
      break;
    case 'settings':
      if (segments[1] === 'pronunciation') screen = <PronunciationScreen />;
      else if (segments[1] === 'learning') screen = <LearningPreferencesScreen />;
      else if (segments[1] === 'offline') screen = <OfflineScreen />;
      else if (segments[1] === 'backup') screen = <BackupScreen />;
      else screen = <SettingsScreen />;
      break;
    case 'about':
      screen = <AboutScreen />;
      break;
    case 'session':
      screen = <SessionScreen />;
      break;
    case 'results':
      screen = (
        <ResultsScreen
          kind={
            segments[1] === 'review' ? 'review' : segments[1] === 'practice' ? 'practice' : 'lesson'
          }
        />
      );
      break;
    case 'onboarding':
      screen = <OnboardingScreen />;
      break;
    case 'gallery':
      screen = <GalleryScreen />;
      break;
    case 'reset':
      screen = <ResetRoute />;
      break;
    default:
      screen = <NotFoundScreen />;
  }

  return (
    <>
      <div className="sr-announcer" aria-live="polite">
        {announcement}
      </div>
      <div className="shell">
        {isSession ? null : <Rail />}
        <main id="main" className="main" tabIndex={-1}>
          {screen}
        </main>
        {isSession ? null : <Dock />}
      </div>
    </>
  );
}

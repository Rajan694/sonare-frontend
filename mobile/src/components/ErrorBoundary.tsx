import React from 'react';
import { View } from 'react-native';
import { BrandMark } from './ui/BrandMark';
import { Text } from './ui/Text';
import { Button } from './ui/Button';
import { reportError } from '../lib/errorReporting';
import i18n from '../i18n';

/**
 * The last net for a render that throws: report it and show the logo with Try again.
 * It wraps the whole navigator, so Try again mounts it afresh and the app starts over at
 * Home — the screen that threw is no longer on the stack to throw again.
 */
interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    reportError(error, true);
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children;

    return (
      <View className="flex-1 bg-bg items-center justify-center px-8 gap-6">
        <BrandMark size={72} />
        <View className="items-center gap-2">
          <Text className="text-t1 text-h2 font-semibold text-center">{i18n.t('common:errorBoundary.title')}</Text>
          <Text className="text-t2 text-bm text-center">{i18n.t('common:errorBoundary.description')}</Text>
        </View>
        <Button variant="accent" onPress={this.reset}>
          {i18n.t('common:actions.tryAgain')}
        </Button>
      </View>
    );
  }
}

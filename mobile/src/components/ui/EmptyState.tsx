import React from 'react';
import { View } from 'react-native';
import { Text } from './Text';
import { Button } from './Button';
import Icon from './Icon';
import { useThemeColors } from '../../theme';

interface EmptyStateAction {
  label: string;
  onPress: () => void;
}

interface EmptyStateProps {
  icon: React.ComponentProps<typeof Icon>['name'];
  title: string;
  body?: string;
  action?: EmptyStateAction;
  /** Rendered in place of the default action button, e.g. a screen's own Button. */
  children?: React.ReactNode;
  /** Compact padding for sheets and menus, where the full py-16 is too tall. */
  compact?: boolean;
}

/**
 * The "nothing here yet" layout GuestPrompt uses for account-only content — a round icon tile,
 * a title, an optional line and an optional action — for any empty screen (StateView's empty state too).
 */
export const EmptyState = ({ icon, title, body, action, children, compact }: EmptyStateProps) => {
  const colors = useThemeColors();
  return (
    <View className={compact ? 'px-6 py-8 items-center' : 'px-8 py-16 items-center'}>
      {/* border-btn: Neo-brutalist frames the tile in black (0 wide in the other themes). */}
      <View
        className={
          compact
            ? 'w-12 h-12 rounded-full bg-s2 border-btn border-ln items-center justify-center mb-3'
            : 'w-16 h-16 rounded-full bg-s2 border-btn border-ln items-center justify-center mb-5'
        }
      >
        <Icon name={icon} size={compact ? 20 : 28} color={colors.t2} />
      </View>
      <Text className="text-t1 text-h2 font-semibold text-center mb-2">{title}</Text>
      {body ? <Text className="text-t2 text-bm text-center mb-6">{body}</Text> : null}
      {children ??
        (action ? (
          <Button variant="accent" onPress={action.onPress} accessibilityLabel={action.label}>
            {action.label}
          </Button>
        ) : null)}
    </View>
  );
};

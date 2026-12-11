import React from 'react';
import { View, TextInput, TextInputProps, Pressable } from 'react-native';
import { cn } from '../../lib/cn';
import Icon from './Icon';
import { useThemeColors } from '../../theme';
import { useTranslation } from 'react-i18next';

interface FieldProps extends Omit<TextInputProps, 'style'> {
  icon?: React.ReactNode;
  clearButton?: boolean;
  onClear?: () => void;
  className?: string;
}

// forwardRef so a form can focus the next field on returnKeyType="next".
// returnKeyType / onSubmitEditing ride along in ...props below either way.
export const Field = React.forwardRef<React.ComponentRef<typeof TextInput>, FieldProps>(function FieldInput(
  { icon, clearButton, onClear, className, secureTextEntry, onFocus, onBlur, ...props },
  ref,
) {
  const { t } = useTranslation('search');
  const colors = useThemeColors();
  const [focused, setFocused] = React.useState(false);
  const [hidden, setHidden] = React.useState(true);
  return (
    <View
      className={cn(
        'flex-row items-center min-h-[44px] px-3.5 bg-s2 border rounded-full gap-2.5',
        focused ? 'border-acc' : 'border-ln2',
        className,
      )}
    >
      {icon}
      {/* Full pill height: Android scrolls a focused input's own box above the keyboard, and a
          text-line-high box left the pill's lower half under it. */}
      <TextInput
        {...props}
        ref={ref}
        secureTextEntry={secureTextEntry ? hidden : undefined}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        className="flex-1 self-stretch text-t1 text-bm font-sans p-0"
        textAlignVertical="center"
        placeholderTextColor={colors.t3}
      />
      {clearButton && onClear ? (
        <Pressable
          onPress={onClear}
          accessibilityRole="button"
          accessibilityLabel={t('field.clear')}
          hitSlop={10}
          className="w-7 h-7 rounded-full items-center justify-center"
        >
          <Icon name="close" size={14} color={colors.t2} />
        </Pressable>
      ) : null}
      {secureTextEntry ? (
        <Pressable
          onPress={() => setHidden((h) => !h)}
          accessibilityRole="button"
          accessibilityLabel={hidden ? t('field.showPassword') : t('field.hidePassword')}
          accessibilityState={{ selected: !hidden }}
          hitSlop={10}
          className="w-7 h-7 rounded-full items-center justify-center"
        >
          <Icon name={hidden ? 'eye' : 'eye-off'} size={16} color={colors.t2} />
        </Pressable>
      ) : null}
    </View>
  );
});

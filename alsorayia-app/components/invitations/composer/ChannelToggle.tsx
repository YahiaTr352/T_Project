import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import { composerStyles as styles } from './composerStyles';

export function ChannelToggle({
  label,
  kind,
  color,
  active,
  onPress,
  cardBg,
  border,
  textColor,
}: {
  label: string;
  kind: 'whatsapp' | 'push';
  color: string;
  active: boolean;
  onPress: () => void;
  cardBg: string;
  border: string;
  textColor: string;
}) {
  const iconColor = active ? color : textColor;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: active }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.channelBtn,
        {
          backgroundColor: active ? color + '0C' : cardBg,
          borderColor: active ? color : border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}>
      <View style={[styles.channelIcon, { backgroundColor: color + '18' }]}>
        {kind === 'whatsapp' ? (
          <Ionicons name="logo-whatsapp" size={22} color={iconColor} />
        ) : (
          <IconSymbol name="bell.fill" size={22} color={iconColor} />
        )}
      </View>
      <View style={[styles.channelCheck, { borderColor: active ? color : border, backgroundColor: active ? color : cardBg }]}>
        {active ? <Ionicons name="checkmark" size={11} color="#FFFFFF" /> : null}
      </View>
      <ThemedText style={[styles.modeText, { color: textColor }]}>
        {label}
      </ThemedText>
      <ThemedText style={[styles.channelDescription, { color: textColor }]}>
        {kind === 'whatsapp' ? 'رسالة على واتساب' : 'داخل التطبيق'}
      </ThemedText>
    </Pressable>
  );
}

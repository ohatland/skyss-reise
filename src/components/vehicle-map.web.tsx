import { StyleSheet, Text, View } from 'react-native';

import { FontSize, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import type { VehicleMapProps } from './vehicle-map';

/** The map library has no web version. In the browser the screen shows the list of buses under this note instead. */
export function VehicleMap(_props: VehicleMapProps) {
  const theme = useTheme();
  return (
    <View style={styles.note}>
      <Text style={{ color: theme.textMuted, fontSize: FontSize.label }}>Kartet vises bare på telefonen. Bussene står i listen under.</Text>
    </View>
  );
}

const styles = StyleSheet.create({ note: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two } });

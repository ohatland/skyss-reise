import { useForegroundPermissions } from 'expo-location';
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { Colors, FontSize } from '@/constants/theme';
import { delayStatus, markerText, regionAround } from '@/core/map';
import type { MarginStatus } from '@/core/transfer';
import type { StopLocation, VehiclePosition } from '@/entur/vehicles';
import { useColorScheme } from '@/hooks/use-color-scheme';

export interface VehicleMapProps {
  vehicles: VehiclePosition[];
  stops: StopLocation[];
  selectedId: string | null;
  onSelect: (vehicleId: string | null) => void;
}

/**
 * The marker fills are the same in light and dark: strong colours with white
 * text and a white edge, so that a bus stands out from the map whatever is under it.
 */
const FILL: Record<MarginStatus, string> = {
  good: Colors.light.marginGood,
  tight: Colors.light.marginTight,
  missed: Colors.light.marginMissed,
};

/** The map: the stops as small dots, each bus as a filled label with its line and delay, and the traveller. */
export function VehicleMap({ vehicles, stops, selectedId, onSelect }: VehicleMapProps) {
  const scheme = useColorScheme();
  const [permission, request] = useForegroundPermissions();

  // Asked once, when the map is first opened. The position is shown on the map and goes nowhere else.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && permission.status === 'undetermined') void request();
  }, [permission, request]);

  // Where the map opens: around the stops, which do not move. Worked out once they are known.
  const region = useMemo(() => regionAround(stops), [stops]);

  return (
    <MapView
      key={stops.length === 0 ? 'empty' : 'stops'}
      style={styles.map}
      initialRegion={region}
      showsUserLocation={permission?.granted ?? false}
      userInterfaceStyle={scheme === 'dark' ? 'dark' : 'light'}
      onPress={() => onSelect(null)}>
      {stops.map((stop) => (
        <Marker
          key={stop.id}
          coordinate={stop}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={false}
          title={stop.name}
          accessibilityLabel={`Holdeplass ${stop.name}`}>
          <View style={styles.stop} />
        </Marker>
      ))}
      {vehicles.map((vehicle) => {
        const selected = vehicle.vehicleId === selectedId;
        return (
          <Marker
            // The text is part of the key, so that the label is drawn again when the delay changes.
            key={`${vehicle.vehicleId}|${markerText(vehicle.line, vehicle.delaySeconds)}|${selected}`}
            coordinate={vehicle}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
            zIndex={selected ? 2 : 1}
            onPress={(event) => {
              event.stopPropagation();
              onSelect(vehicle.vehicleId);
            }}
            accessibilityLabel={`${vehicle.line} mot ${vehicle.destination}`}>
            <View style={[styles.bus, { backgroundColor: FILL[delayStatus(vehicle.delaySeconds)] }, selected && styles.selected]}>
              <Text style={styles.busText}>{markerText(vehicle.line, vehicle.delaySeconds)}</Text>
            </View>
          </Marker>
        );
      })}
    </MapView>
  );
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  stop: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#ffffff', borderWidth: 3, borderColor: '#1f1f1e' },
  bus: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#ffffff',
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  selected: { borderColor: '#1f1f1e', borderWidth: 3 },
  busText: { color: '#ffffff', fontSize: FontSize.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
});

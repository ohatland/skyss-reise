import { useForegroundPermissions } from 'expo-location';
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { Colors, FontSize } from '@/constants/theme';
import { delayBadge, delayStatus, headingOffset, markerText, regionAround } from '@/core/map';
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
 * The marker colours are the same in light and dark, so that a bus stands out
 * from the map whatever is under it: the line number white on dark with a
 * white edge, and the delay in a badge of its own in the colour of the delay.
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
            key={`${vehicle.vehicleId}|${markerText(vehicle.line, vehicle.delaySeconds)}|${Math.round((vehicle.bearing ?? -1) / 15)}|${selected}`}
            coordinate={vehicle}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
            zIndex={selected ? 2 : 1}
            onPress={(event) => {
              event.stopPropagation();
              onSelect(vehicle.vehicleId);
            }}
            accessibilityLabel={`${vehicle.line} mot ${vehicle.destination}`}>
            <BusMarker vehicle={vehicle} selected={selected} />
          </Marker>
        );
      })}
    </MapView>
  );
}

/** The marker is drawn in a square with room for the arrow around the line number. */
const MARKER_SIZE = 64;
const ARROW_RADIUS = 24;

/**
 * One bus: its line number in the middle, an arrow on the side it is heading
 * towards, and the delay as a badge of its own at the top right, so that the
 * two numbers are not read as one.
 */
function BusMarker({ vehicle, selected }: { vehicle: VehiclePosition; selected: boolean }) {
  const heading = headingOffset(vehicle.bearing, ARROW_RADIUS);
  const badge = delayBadge(vehicle.delaySeconds);
  return (
    <View style={styles.marker}>
      {heading && (
        <View
          style={[
            styles.arrow,
            { left: MARKER_SIZE / 2 + heading.x - 7, top: MARKER_SIZE / 2 + heading.y - 7, transform: [{ rotate: `${heading.degrees}deg` }] },
          ]}
        />
      )}
      <View style={[styles.bus, selected && styles.selected]}>
        <Text style={styles.busText}>{vehicle.line}</Text>
      </View>
      {badge && (
        <View style={[styles.badge, { backgroundColor: FILL[delayStatus(vehicle.delaySeconds)] }]}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  marker: { width: MARKER_SIZE, height: MARKER_SIZE, alignItems: 'center', justifyContent: 'center' },
  // A triangle pointing up, turned to the bearing: dark with the same edge colour as the number.
  arrow: {
    position: 'absolute',
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 14,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#1f1f1e',
  },
  badge: {
    position: 'absolute',
    top: 6,
    right: 0,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  badgeText: { color: '#ffffff', fontSize: FontSize.label, fontWeight: '700', fontVariant: ['tabular-nums'] },
  map: { flex: 1 },
  stop: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#ffffff', borderWidth: 3, borderColor: '#1f1f1e' },
  bus: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#1f1f1e',
    shadowColor: '#000000',
    shadowOpacity: 0.35,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  selected: { borderColor: '#378add', borderWidth: 3 },
  busText: { color: '#ffffff', fontSize: FontSize.body, fontWeight: '700', fontVariant: ['tabular-nums'] },
});

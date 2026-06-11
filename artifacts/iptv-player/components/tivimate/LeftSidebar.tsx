import { Feather } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";

export type SidebarSection = "tv" | "search" | "settings";

const ITEMS: { id: SidebarSection; icon: keyof typeof Feather.glyphMap; label: string }[] = [
  { id: "tv",       icon: "tv",       label: "TV" },
  { id: "search",   icon: "search",   label: "Search" },
  { id: "settings", icon: "settings", label: "Settings" },
];

interface Props {
  activeSection: SidebarSection;
  onSectionChange: (s: SidebarSection) => void;
  accentColor?: string;
}

export function LeftSidebar({ activeSection, onSectionChange, accentColor = "#3B82F6" }: Props) {
  const insets = useSafeAreaInsets();
  const colors = useColors();

  return (
    <View style={[styles.sidebar, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }]}>
      {/* Logo */}
      <View style={styles.logo}>
        <Text style={[styles.logoText, { color: accentColor }]}>tv</Text>
      </View>

      <View style={styles.divider} />

      {/* Nav items */}
      <View style={styles.items}>
        {ITEMS.map((item) => {
          const active = activeSection === item.id;
          return (
            <Pressable
              key={item.id}
              onPress={() => onSectionChange(item.id)}
              style={({ pressed }) => [
                styles.item,
                active && [styles.itemActive, { backgroundColor: `${accentColor}22` }],
                pressed && styles.itemPressed,
              ]}
            >
              <Feather
                name={item.icon}
                size={22}
                color={active ? accentColor : "#5a6b7c"}
              />
              {active && <View style={[styles.activeIndicator, { backgroundColor: accentColor }]} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sidebar: {
    width: 56,
    backgroundColor: "#0e0f18",
    borderRightWidth: 1,
    borderRightColor: "#1a1d2e",
    alignItems: "center",
    gap: 4,
  },
  logo: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#1a1d2e",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  logoText: {
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  divider: {
    width: 32,
    height: 1,
    backgroundColor: "#1a1d2e",
    marginBottom: 8,
  },
  items: {
    flex: 1,
    gap: 2,
    width: "100%",
    alignItems: "center",
  },
  item: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  itemActive: {
    borderRadius: 10,
  },
  itemPressed: {
    opacity: 0.7,
  },
  activeIndicator: {
    position: "absolute",
    right: 0,
    width: 3,
    height: 20,
    borderTopLeftRadius: 2,
    borderBottomLeftRadius: 2,
  },
});

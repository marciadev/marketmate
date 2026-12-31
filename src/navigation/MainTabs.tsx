import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { HomeScreen } from '../features/home/HomeScreen';
import { ListsScreen } from '../features/lists/ListsScreen';
import { colors } from '../theme/colors';
import { ProductsScreen } from '../features/products/ProductsScreen';
import { SupermarketsScreen } from '../features/supermarkets/SupermarketsScreen';

type TabKey = 'home' | 'lists' | 'products' | 'supermarkets' | 'expenses';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'home', label: 'Inicio' },
  { key: 'lists', label: 'Listas' },
  { key: 'products', label: 'Productos' },
  { key: 'supermarkets', label: 'Súpers' },
  { key: 'expenses', label: 'Gastos' },
];

function PlaceholderScreen({ title, description }: { title: string; description: string }) {
  return (
    <View style={styles.placeholder}>
      <Text style={styles.placeholderTitle}>{title}</Text>
      <Text style={styles.placeholderDesc}>{description}</Text>
    </View>
  );
}

export function MainTabs() {
  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const insets = useSafeAreaInsets();

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.content}>
        {activeTab === 'home' && <HomeScreen onGoToLists={() => setActiveTab('lists')} />}
        {activeTab === 'lists' && <ListsScreen />}
        {activeTab === 'products' && (
          <ProductsScreen />
        )}
        {activeTab === 'supermarkets' && (
          <SupermarketsScreen />
        )}
        {activeTab === 'expenses' && (
          <PlaceholderScreen
            title="Gastos"
            description="Próximo sprint: historial de compras registradas."
          />
        )}
      </View>

      <View
        style={[
          styles.tabBar,
          { paddingBottom: Math.max(insets.bottom, 10) },
        ]}
      >
        {TABS.map((tab) => {
          const active = tab.key === activeTab;
          return (
            <Pressable
              key={tab.key}
              style={styles.tabItem}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {tab.label}
              </Text>
              {active && <View style={styles.indicator} />}
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 4,
  },
  tabLabel: { fontSize: 12, fontWeight: '500', color: colors.textSecondary },
  tabLabelActive: { color: colors.primary, fontWeight: '700' },
  indicator: {
    width: 18,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  placeholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 8,
  },
  placeholderTitle: { fontSize: 22, fontWeight: '700', color: colors.text },
  placeholderDesc: { fontSize: 14, color: colors.textSecondary, textAlign: 'center' },
});
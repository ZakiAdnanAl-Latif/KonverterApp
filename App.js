import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { createStyles } from './App.styles';

const STORAGE_KEY = 'konverter-satuan-preferences-v1';
const MAX_HISTORY = 8;

// Keep conversion rules together so adding a unit pair does not affect the UI.
const KONVERSI = [
  {
    id: 'km-mil',
    label: 'Km ke Mil',
    kategori: 'Panjang',
    ikon: '🌍',
    satuanAsal: 'km',
    satuanHasil: 'mil',
    hitung: (x) => x * 0.621371,
    hitungBalik: (x) => x / 0.621371,
  },
  {
    id: 'kg-lb',
    label: 'Kg ke Pon',
    kategori: 'Berat',
    ikon: '⚖️',
    satuanAsal: 'kg',
    satuanHasil: 'lb',
    hitung: (x) => x * 2.20462,
    hitungBalik: (x) => x / 2.20462,
  },
  {
    id: 'c-f',
    label: '°C ke °F',
    kategori: 'Suhu',
    ikon: '🌡️',
    satuanAsal: '°C',
    satuanHasil: '°F',
    hitung: (x) => (x * 9) / 5 + 32,
    hitungBalik: (x) => ((x - 32) * 5) / 9,
  },
];

function parseInput(text) {
  const trimmed = text.trim();
  if (!trimmed) return { value: null, error: '' };

  const normalized = trimmed.replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) {
    return {
      value: null,
      error: 'Masukkan angka yang valid, misalnya 10 atau 2,5.',
    };
  }

  const value = Number(normalized);
  if (!Number.isFinite(value)) {
    return { value: null, error: 'Angka terlalu besar untuk dikonversi.' };
  }

  return { value, error: '' };
}

function isValidHistory(value) {
  return (
    value &&
    typeof value.id === 'string' &&
    typeof value.conversionId === 'string' &&
    typeof value.input === 'string' &&
    typeof value.result === 'string'
  );
}

export default function App() {
  const [angka, setAngka] = useState('');
  const [pilihanId, setPilihanId] = useState(KONVERSI[0].id);
  const [isSwapped, setIsSwapped] = useState(false);
  const [tema, setTema] = useState('light');
  const [riwayat, setRiwayat] = useState([]);
  const [favorit, setFavorit] = useState([]);
  const [sudahDimuat, setSudahDimuat] = useState(false);
  const [toast, setToast] = useState('');

  const resultAnimation = useRef(new Animated.Value(1)).current;
  const swapAnimation = useRef(new Animated.Value(0)).current;
  const toastAnimation = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef(null);
  const styles = useMemo(() => createStyles(tema === 'dark'), [tema]);
  const pilihan = KONVERSI.find((item) => item.id === pilihanId) || KONVERSI[0];
  const input = parseInput(angka);
  const hasilAngka =
    input.value === null
      ? null
      : isSwapped
        ? pilihan.hitungBalik(input.value)
        : pilihan.hitung(input.value);
  const hasil = hasilAngka === null ? '' : hasilAngka.toFixed(2);
  const satuanAsal = isSwapped ? pilihan.satuanHasil : pilihan.satuanAsal;
  const satuanHasil = isSwapped ? pilihan.satuanAsal : pilihan.satuanHasil;

  function showToast(message) {
    setToast(message);
    Animated.timing(toastAnimation, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();

    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      Animated.timing(toastAnimation, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }).start();
    }, 2300);
  }

  useEffect(() => {
    let active = true;

    async function loadPreferences() {
      try {
        const savedValue = await AsyncStorage.getItem(STORAGE_KEY);
        if (!savedValue) return;

        const saved = JSON.parse(savedValue);
        if (!active || !saved || typeof saved !== 'object') return;

        if (saved.tema === 'dark' || saved.tema === 'light') setTema(saved.tema);
        if (Array.isArray(saved.favorit)) {
          setFavorit(saved.favorit.filter((id) => KONVERSI.some((item) => item.id === id)));
        }
        if (Array.isArray(saved.riwayat)) {
          setRiwayat(saved.riwayat.filter(isValidHistory).slice(0, MAX_HISTORY));
        }
      } catch (error) {
        console.error('Gagal memuat preferensi konverter:', error);
        if (active) showToast('Preferensi tidak dapat dimuat.');
      } finally {
        if (active) setSudahDimuat(true);
      }
    }

    loadPreferences();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sudahDimuat) return;

    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ tema, favorit, riwayat }),
    ).catch((error) => {
      console.error('Gagal menyimpan preferensi konverter:', error);
      showToast('Preferensi tidak dapat disimpan.');
    });
  }, [tema, favorit, riwayat, sudahDimuat]);

  useEffect(() => {
    if (!hasil) {
      resultAnimation.setValue(1);
      return;
    }

    resultAnimation.setValue(0);
    Animated.parallel([
      Animated.timing(resultAnimation, {
        toValue: 1,
        duration: 260,
        useNativeDriver: true,
      }),
    ]).start();
  }, [hasil, resultAnimation]);

  useEffect(() => {
    if (!sudahDimuat || !hasil || input.error) return undefined;

    const timer = setTimeout(() => {
      const currentKey = `${pilihan.id}:${isSwapped}:${angka}`;
      const entry = {
        id: `${Date.now()}-${currentKey}`,
        conversionId: pilihan.id,
        swapped: isSwapped,
        input: angka,
        result: hasil,
      };

      setRiwayat((current) => {
        const withoutDuplicate = current.filter(
          (item) => `${item.conversionId}:${item.swapped}:${item.input}` !== currentKey,
        );
        return [entry, ...withoutDuplicate].slice(0, MAX_HISTORY);
      });
    }, 850);

    return () => clearTimeout(timer);
  }, [angka, hasil, input.error, isSwapped, pilihan.id, sudahDimuat]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  function selectConversion(item) {
    setPilihanId(item.id);
    setIsSwapped(false);
    swapAnimation.setValue(0);
  }

  function toggleSwap() {
    const nextValue = !isSwapped;
    Animated.timing(swapAnimation, {
      toValue: nextValue ? 1 : 0,
      duration: 320,
      useNativeDriver: true,
    }).start();
    setIsSwapped(nextValue);
  }

  function toggleFavorite() {
    setFavorit((current) =>
      current.includes(pilihan.id)
        ? current.filter((id) => id !== pilihan.id)
        : [...current, pilihan.id],
    );
    showToast(favorit.includes(pilihan.id) ? 'Favorit dihapus.' : 'Ditambahkan ke favorit.');
  }

  async function copyResult() {
    if (!hasil) return;

    try {
      await Clipboard.setStringAsync(`${hasil} ${satuanHasil}`);
      showToast('Berhasil disalin');
    } catch (error) {
      console.error('Gagal menyalin hasil konversi:', error);
      showToast('Hasil tidak dapat disalin.');
    }
  }

  function restoreHistory(entry) {
    const conversion = KONVERSI.find((item) => item.id === entry.conversionId);
    if (!conversion) return;

    selectConversion(conversion);
    setIsSwapped(Boolean(entry.swapped));
    swapAnimation.setValue(entry.swapped ? 1 : 0);
    setAngka(entry.input);
  }

  const swapRotation = swapAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });
  const toastTranslate = toastAnimation.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 0],
  });

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style={tema === 'dark' ? 'light' : 'dark'} />
      <LinearGradient
        colors={
          tema === 'dark'
            ? ['#11172A', '#191D34', '#141B2D']
            : ['#F9FAFF', '#F1F4FF', '#F8F7FC']
        }
        locations={[0, 0.55, 1]}
        style={styles.gradientBackground}
      />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.page}>
          <View style={styles.header}>
            <View style={styles.brand}>
              <View style={styles.brandIcon}>
                <Text style={styles.brandIconText}>↗</Text>
              </View>
              <Text style={styles.brandName}>Konversi</Text>
            </View>
            <Pressable
              accessibilityLabel={tema === 'dark' ? 'Aktifkan tema terang' : 'Aktifkan tema gelap'}
              accessibilityRole="button"
              onPress={() => setTema((current) => (current === 'dark' ? 'light' : 'dark'))}
              style={({ pressed }) => [styles.themeToggle, pressed && styles.pressed]}
            >
              <Text style={styles.themeIcon}>{tema === 'dark' ? '☀' : '☾'}</Text>
              <Text style={styles.themeLabel}>{tema === 'dark' ? 'Terang' : 'Gelap'}</Text>
            </Pressable>
          </View>

          <View style={styles.hero}>
            <View style={styles.eyebrow}>
              <View style={styles.eyebrowDot} />
              <Text style={styles.eyebrowText}>KONVERTER SATUAN</Text>
            </View>
            <Text style={styles.title}>
              Konversi, <Text style={styles.titleAccent}>tanpa ribet.</Text>
            </Text>
            <Text style={styles.subtitle}>
              Hasil akurat untuk kebutuhan sehari-hari.
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionTitle}>Pilih konversi</Text>
                <Text style={styles.sectionHint}>Mulai dari kategori yang kamu butuhkan</Text>
              </View>
            </View>
            <View style={styles.conversionList}>
              {KONVERSI.map((item) => {
                const active = pilihan.id === item.id;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    key={item.id}
                    onPress={() => selectConversion(item)}
                    style={({ pressed }) => [
                      styles.conversionOption,
                      active && styles.conversionOptionActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={[styles.categoryIcon, active && styles.categoryIconActive]}>
                      <Text style={styles.categoryEmoji}>{item.ikon}</Text>
                    </View>
                    <View style={styles.conversionCopy}>
                      <Text style={[styles.conversionLabel, active && styles.conversionLabelActive]}>
                        {item.kategori}
                      </Text>
                      <Text style={styles.conversionUnits}>{item.label}</Text>
                    </View>
                    <View style={[styles.radio, active && styles.radioActive]}>
                      {active && <View style={styles.radioDot} />}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionTitle}>Nilai yang dikonversi</Text>
                <Text style={styles.sectionHint}>Hasil diperbarui otomatis saat kamu mengetik</Text>
              </View>
              <Pressable
                accessibilityLabel={favorit.includes(pilihan.id) ? 'Hapus dari favorit' : 'Tambah ke favorit'}
                accessibilityRole="button"
                onPress={toggleFavorite}
                style={({ pressed }) => [styles.favoriteButton, pressed && styles.pressed]}
              >
                <Text style={[styles.favoriteIcon, favorit.includes(pilihan.id) && styles.favoriteActive]}>
                  {favorit.includes(pilihan.id) ? '★' : '☆'}
                </Text>
              </Pressable>
            </View>

            <Text style={styles.fieldLabel}>DARI · {satuanAsal}</Text>
            <TextInput
              accessibilityLabel={`Nilai dalam ${satuanAsal}`}
              keyboardType="decimal-pad"
              onChangeText={setAngka}
              placeholder="Contoh: 10"
              placeholderTextColor={styles.inputPlaceholder.color}
              returnKeyType="done"
              selectTextOnFocus
              style={styles.input}
              value={angka}
            />
            {input.error ? <Text style={styles.errorText}>{input.error}</Text> : null}

            <Pressable
              accessibilityLabel="Tukar satuan asal dan tujuan"
              accessibilityRole="button"
              onPress={toggleSwap}
              style={({ pressed }) => [styles.swapButton, pressed && styles.pressed]}
            >
              <Animated.Text style={[styles.swapIcon, { transform: [{ rotate: swapRotation }] }]}>
                ⇅
              </Animated.Text>
              <Text style={styles.swapText}>Tukar satuan</Text>
            </Pressable>

            <Text style={styles.fieldLabel}>HASIL · {satuanHasil}</Text>
            <Animated.View
              style={[
                styles.resultCard,
                {
                  opacity: resultAnimation,
                  transform: [
                    {
                      translateY: resultAnimation.interpolate({
                        inputRange: [0, 1],
                        outputRange: [8, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <View style={styles.resultCopy}>
                <Text style={styles.resultCaption}>HASIL KONVERSI</Text>
                <Text accessibilityLiveRegion="polite" style={styles.resultValue}>
                  {hasil ? `${hasil} ${satuanHasil}` : '—'}
                </Text>
              </View>
              <Pressable
                accessibilityLabel="Salin hasil konversi"
                accessibilityRole="button"
                disabled={!hasil}
                onPress={copyResult}
                style={({ pressed }) => [
                  styles.copyButton,
                  !hasil && styles.copyButtonDisabled,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.copyIcon}>▢</Text>
                <Text style={styles.copyLabel}>Salin</Text>
              </Pressable>
            </Animated.View>

            <Pressable
              accessibilityRole="button"
              onPress={() => setAngka('')}
              style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
            >
              <Text style={styles.clearButtonText}>Hapus nilai</Text>
            </Pressable>
          </View>

          {favorit.length > 0 && (
            <View style={styles.sectionBlock}>
              <View style={styles.listHeading}>
                <Text style={styles.sectionTitle}>Favorit</Text>
                <Text style={styles.listCount}>{favorit.length} tersimpan</Text>
              </View>
              <View style={styles.card}>
                {favorit.map((id) => {
                  const item = KONVERSI.find((conversion) => conversion.id === id);
                  if (!item) return null;
                  return (
                    <Pressable
                      accessibilityRole="button"
                      key={item.id}
                      onPress={() => selectConversion(item)}
                      style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}
                    >
                      <Text style={styles.listEmoji}>{item.ikon}</Text>
                      <View style={styles.listCopy}>
                        <Text style={styles.listTitle}>{item.kategori}</Text>
                        <Text style={styles.listSubtitle}>{item.label}</Text>
                      </View>
                      <Text style={styles.listArrow}>›</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          <View style={styles.sectionBlock}>
            <View style={styles.listHeading}>
              <View>
                <Text style={styles.sectionTitle}>Riwayat terakhir</Text>
                <Text style={styles.sectionHint}>Otomatis tersimpan di perangkat ini</Text>
              </View>
              {riwayat.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setRiwayat([])}
                  style={({ pressed }) => [styles.clearHistoryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.clearHistoryText}>Hapus semua</Text>
                </Pressable>
              )}
            </View>
            {riwayat.length === 0 ? (
              <View style={[styles.card, styles.emptyHistory]}>
                <Text style={styles.emptyIcon}>↻</Text>
                <Text style={styles.emptyTitle}>Belum ada riwayat</Text>
                <Text style={styles.emptyText}>Hasil konversimu akan muncul di sini.</Text>
              </View>
            ) : (
              <View style={styles.card}>
                {riwayat.map((entry) => {
                  const conversion = KONVERSI.find((item) => item.id === entry.conversionId);
                  if (!conversion) return null;
                  const source = entry.swapped ? conversion.satuanHasil : conversion.satuanAsal;
                  const target = entry.swapped ? conversion.satuanAsal : conversion.satuanHasil;
                  return (
                    <View key={entry.id} style={styles.historyRow}>
                      <Pressable
                        accessibilityLabel={`Gunakan kembali ${entry.input} ${source} ke ${target}`}
                        accessibilityRole="button"
                        onPress={() => restoreHistory(entry)}
                        style={({ pressed }) => [styles.historyContent, pressed && styles.pressed]}
                      >
                        <View style={styles.historyIcon}>
                          <Text style={styles.historyEmoji}>{conversion.ikon}</Text>
                        </View>
                        <View style={styles.listCopy}>
                          <Text style={styles.listTitle}>
                            {entry.input} {source} <Text style={styles.historyArrow}>→</Text> {entry.result} {target}
                          </Text>
                          <Text style={styles.listSubtitle}>{conversion.kategori}</Text>
                        </View>
                      </Pressable>
                      <Pressable
                        accessibilityLabel="Hapus item riwayat"
                        accessibilityRole="button"
                        onPress={() => setRiwayat((current) => current.filter((item) => item.id !== entry.id))}
                        style={({ pressed }) => [styles.deleteHistoryButton, pressed && styles.pressed]}
                      >
                        <Text style={styles.deleteHistoryText}>×</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          <Text style={styles.footer}>Sederhana, cepat, dan selalu siap membantu.</Text>
        </View>
      </ScrollView>

      <Animated.View
        accessibilityLiveRegion="polite"
        pointerEvents="none"
        style={[
          styles.toast,
          {
            opacity: toastAnimation,
            transform: [{ translateY: toastTranslate }],
          },
        ]}
      >
        <Text style={styles.toastCheck}>✓</Text>
        <Text style={styles.toastText}>{toast}</Text>
      </Animated.View>
    </SafeAreaView>
  );
}

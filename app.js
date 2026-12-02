const { useState, useEffect, useMemo } = React;

        // Firebase Configuration (Proyek beetle-01)
        const firebaseConfig = {
            apiKey: "AIzaSyADLxux8POqyGgMKsim5vLlveVLUlkOUeI",
            authDomain: "beetle-01.firebaseapp.com",
            projectId: "beetle-01",
            storageBucket: "beetle-01.firebasestorage.app",
            messagingSenderId: "1007026911896",
            appId: "1:1007026911896:web:c24cd0fce2819bda7baeed"
        };

        let db = null;
        let legacyMigrationPromise = null;
        try {
            if (!firebase.apps.length) {
                firebase.initializeApp(firebaseConfig);
            }
            db = firebase.firestore();
        } catch (e) {
            console.error("Firebase init error:", e);
        }

            // MIGRASI JATUH TEMPO LAMA: 20 MENJADI 27
            async function perbaikiJatuhTempo20Ke27() {
                if (!db) {
                    alert("Firebase belum terhubung.");
                    return;
                }

                const yakin = confirm(
                    "Semua pelanggan dengan jatuh tempo 20 akan diubah menjadi 27. Lanjutkan?"
                );

                if (!yakin) return;

                try {
                    const daftarKoleksi = [
                        "customers",
                        "customerProfiles",
                        "customerBills"
                    ];

                    let totalDiubah = 0;

                    for (const namaKoleksi of daftarKoleksi) {
                        const koleksi = db.collection(namaKoleksi);

                        const [hasilString, hasilAngka] = await Promise.all([
                            koleksi.where("jatuhTempo", "==", "20").get(),
                            koleksi.where("jatuhTempo", "==", 20).get()
                        ]);

                        const dokumenUnik = new Map();

                        hasilString.docs.forEach(doc => {
                            dokumenUnik.set(doc.id, doc);
                        });

                        hasilAngka.docs.forEach(doc => {
                            dokumenUnik.set(doc.id, doc);
                        });

                        const daftarDokumen = [...dokumenUnik.values()];

                        for (let i = 0; i < daftarDokumen.length; i += 400) {
                            const batch = db.batch();

                            daftarDokumen.slice(i, i + 400).forEach(doc => {
                                batch.update(doc.ref, {
                                    jatuhTempo: "27"
                                });
                            });

                            await batch.commit();
                        }

                        totalDiubah += daftarDokumen.length;

                        console.log(
                            namaKoleksi + ": " + daftarDokumen.length + " dokumen diperbaiki."
                        );
                    }

                    alert(
                        "Berhasil! Total " + totalDiubah +
                        " dokumen telah diperbaiki dari tanggal 20 menjadi 27."
                    );

                } catch (error) {
                    console.error("Kesalahan migrasi:", error);
                    alert("Migrasi gagal: " + error.message);
                }
            }


        const PAKET_LIST = [
            { id: 1, nama: "10 Mbps", harga: 100000 },
            { id: 2, nama: "20 Mbps", harga: 150000 },
            { id: 3, nama: "30 Mbps", harga: 200000 },
            { id: 4, nama: "50 Mbps", harga: 250000 }
        ];

        function App() {
            const [tanggalSekarang, setTanggalSekarang] = useState(new Date());
            const [activeTab, setActiveTab] = useState("dashboard"); // dashboard, pelanggan, pengeluaran
                const [bulanAktif, setBulanAktif] = useState("Desember 2026");
            const [filterJatuhTempo, setFilterJatuhTempo] = useState("semua");
            const [editTempoId, setEditTempoId] = useState(null);
            const [editTempoValue, setEditTempoValue] = useState("5");
            const [pelanggan, setPelanggan] = useState([]);
            const [searchPelanggan, setSearchPelanggan] = useState("");
            const [pengeluaran, setPengeluaran] = useState([]);
            const [loading, setLoading] = useState(true);
            const [isOnline, setIsOnline] = useState(false);
            // Memperbarui tanggal berdasarkan kalender perangkat setiap menit
            useEffect(() => {
                const intervalTanggal = setInterval(() => {
                    setTanggalSekarang(new Date());
                }, 60000);

                return () => clearInterval(intervalTanggal);
            }, []);

            // Modal Form
            const [showModalPelanggan, setShowModalPelanggan] = useState(false);
            const [showModalPengeluaran, setShowModalPengeluaran] = useState(false);
            const [formNama, setFormNama] = useState("");
            const [formAlamat, setFormAlamat] = useState("");
            const [formPaket, setFormPaket] = useState(150000);
            const [formTempo, setFormTempo] = useState("10");
            const [formNoHp, setFormNoHp] = useState("");

            const [formKategori, setFormKategori] = useState("Alat/Kabel");
            const [formDeskripsi, setFormDeskripsi] = useState("");
            const [formNominal, setFormNominal] = useState("");

            // ID pelanggan dibuat stabil agar profil yang sama tidak dibuat berulang.
            const getCustomerId = (data) => {
                const phone = (data.noHp || "").replace(/\D/g, "");
                const identity = phone || `${(data.nama || "").trim().toLowerCase()}_${(data.alamat || "").trim().toLowerCase()}`;
                return "cust_" + encodeURIComponent(identity || Date.now().toString()).replace(/%/g, "_");
            };

            const getBillId = (customerId, month) =>
                `${customerId}__${encodeURIComponent(month).replace(/%/g, "_")}`;

            // Migrasi data lama lalu sinkronkan profil permanen dengan tagihan bulanan.
            // Setiap profil otomatis mendapat satu tagihan pada setiap bulan aktif.
            useEffect(() => {
                if (!db) {
                    setLoading(false);
                    return;
                }

                let unsubProfiles = null;
                let unsubBills = null;
                let unsubPengeluaran = null;
                let profiles = [];
                let bills = [];
                let profilesReady = false;
                let billsReady = false;
                let reconciling = false;
                let cancelled = false;

                const reconcileMonthBills = async () => {
                    if (!profilesReady || !billsReady || reconciling || cancelled) return;
                    reconciling = true;
                    try {
                        const existingIds = new Set(bills.map(b => b.customerId));
                        const missingProfiles = profiles.filter(profile => !existingIds.has(profile.id));

                        // Batch dibuat hanya untuk tagihan yang belum ada.
                        // Dokumen yang sudah lunas tidak pernah ditimpa atau di-reset.
                        for (let i = 0; i < missingProfiles.length; i += 400) {
                            const batch = db.batch();
                            missingProfiles.slice(i, i + 400).forEach(profile => {
                                const billId = getBillId(profile.id, bulanAktif);
                                const billRef = db.collection("customerBills").doc(billId);
                                batch.set(billRef, {
                                    customerId: profile.id,
                                    bulan: bulanAktif,
                                    nominal: Number(profile.nominal || 0),
                                    jatuhTempo: profile.jatuhTempo || "10",
                                    lunas: false,
                                    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                                    generatedFromProfile: true
                                }, { merge: false });
                            });
                            await batch.commit();
                        }
                    } catch (err) {
                        console.error("Gagal membuat tagihan bulan aktif:", err);
                        setIsOnline(false);
                    } finally {
                        reconciling = false;
                    }
                };

                const startListeners = async () => {
                    try {
                        // Migrasi dijalankan satu kali per sesi, bukan setiap pergantian bulan.
                        // Ini mencegah status lunas lama menimpa perubahan yang baru dibuat.
                        if (!legacyMigrationPromise) {
                            legacyMigrationPromise = (async () => {
                                const legacySnap = await db.collection("customers").get();
                                for (const doc of legacySnap.docs) {
                                    const old = doc.data();
                                    if (!old.nama) continue;

                                    const customerId = getCustomerId(old);
                                    const month = old.bulan || bulanAktif;
                                    const billId = getBillId(customerId, month);

                                    await db.collection("customerProfiles").doc(customerId).set({
                                        nama: old.nama,
                                        alamat: old.alamat || "-",
                                        nominal: Number(old.nominal || 0),
                                        jatuhTempo: old.jatuhTempo || "10",
                                        noHp: old.noHp || "",
                                        migratedFromLegacy: true,
                                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                                    }, { merge: true });

                                    await db.collection("customerBills").doc(billId).set({
                                        customerId,
                                        bulan: month,
                                        nominal: Number(old.nominal || 0),
                                        lunas: Boolean(old.lunas),
                                        jatuhTempo: old.jatuhTempo || "10",
                                        createdAt: old.createdAt || firebase.firestore.FieldValue.serverTimestamp(),
                                        migratedFromLegacy: true
                                    }, { merge: true });
                                }
                            })();
                        }
                        await legacyMigrationPromise;
                        if (cancelled) return;

                        unsubProfiles = db.collection("customerProfiles").onSnapshot((snap) => {
                            profiles = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                            profilesReady = true;
                            reconcileMonthBills();
                        }, (err) => {
                            console.error("Firestore profile sync error:", err);
                            setIsOnline(false);
                            setLoading(false);
                        });

                        unsubBills = db.collection("customerBills")
                            .where("bulan", "==", bulanAktif)
                            .onSnapshot((snap) => {
                                bills = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                                billsReady = true;
                                const profileMap = new Map(profiles.map(profile => [profile.id, profile]));
                                const joined = bills.filter(bill => !bill.deleted).map(bill => {
                                    const profile = profileMap.get(bill.customerId);
                                    if (!profile) return null;
                                    return {
                                        ...profile,
                                        ...bill,
                                        id: profile.id,
                                        billId: bill.id,
                                        nama: profile.nama,
                                        alamat: profile.alamat,
                                        noHp: profile.noHp,
                                        nominal: Number(bill.nominal ?? profile.nominal ?? 0),
                                        jatuhTempo: bill.jatuhTempo || profile.jatuhTempo || "10"
                                    };
                                }).filter(Boolean);

                                setPelanggan(joined);
                                setLoading(false);
                                setIsOnline(true);
                                reconcileMonthBills();
                            }, (err) => {
                                console.error("Firestore bill sync error:", err);
                                setIsOnline(false);
                                setLoading(false);
                            });

                        unsubPengeluaran = db.collection("expenses")
                            .where("bulan", "==", bulanAktif)
                            .onSnapshot((snap) => {
                                setPengeluaran(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })));
                            }, (err) => {
                                console.error("Firestore expense sync error:", err);
                            });
                    } catch (err) {
                        console.error("Migrasi pelanggan lama gagal:", err);
                        setIsOnline(false);
                        setLoading(false);
                    }
                };

                startListeners();

                return () => {
                    cancelled = true;
                    if (unsubProfiles) unsubProfiles();
                    if (unsubBills) unsubBills();
                    if (unsubPengeluaran) unsubPengeluaran();
                };
            }, [bulanAktif]);

            const formatRp = (num) => "Rp " + Number(num || 0).toLocaleString("id-ID");
            // ======================================================
                // SISTEM CEK JATUH TEMPO OTOMATIS
                // Mengikuti tanggal kalender perangkat
                // ======================================================

                const getStatusJatuhTempo = (pelanggan) => {
                    // Tagihan lunas tidak perlu diberi penanda pengingat atau terlambat
                    if (pelanggan.lunas) return "normal";

                    const daftarBulan = [
                        "Januari", "Februari", "Maret", "April", "Mei", "Juni",
                        "Juli", "Agustus", "September", "Oktober", "November", "Desember"
                    ];
                    const [namaBulan, tahun] = bulanAktif.split(" ");
                    const nomorBulan = daftarBulan.indexOf(namaBulan);
                    if (nomorBulan === -1) return "normal";

                    const tanggalTempo = Number(pelanggan.jatuhTempo || 10);
                    if (!Number.isFinite(tanggalTempo) || tanggalTempo < 1) return "normal";

                    const hariTerakhir = new Date(Number(tahun), nomorBulan + 1, 0).getDate();
                    const tanggalValid = Math.min(tanggalTempo, hariTerakhir);
                    const tanggalJatuhTempo = new Date(Number(tahun), nomorBulan, tanggalValid);
                    const hariIni = new Date(tanggalSekarang);
                    tanggalJatuhTempo.setHours(0, 0, 0, 0);
                    hariIni.setHours(0, 0, 0, 0);

                    const selisihHari = Math.round(
                        (tanggalJatuhTempo.getTime() - hariIni.getTime()) / 86400000
                    );
                    if (selisihHari < 0) return "terlambat";
                    if (selisihHari <= 3) return "pengingat";
                    return "normal";
                };

            // Kalkulasi Keuangan
            const totalPemasukan = useMemo(() => {
                return pelanggan.filter(p => p.lunas).reduce((acc, cur) => acc + (cur.nominal || 0), 0);
            }, [pelanggan]);

            const totalPotensi = useMemo(() => {
                return pelanggan.reduce((acc, cur) => acc + (cur.nominal || 0), 0);
            }, [pelanggan]);

            const totalPengeluaran = useMemo(() => {
                return pengeluaran.reduce((acc, cur) => acc + (cur.nominal || 0), 0);
            }, [pengeluaran]);

            const labaBersih = totalPemasukan - totalPengeluaran;

            const pelangganTersaring = useMemo(() => {
                const q = searchPelanggan.trim().toLocaleLowerCase("id-ID");
                if (!q) return pelanggan;
                return pelanggan.filter(p =>
                    [p.nama, p.alamat, p.noHp]
                        .some(value => String(value || "").toLocaleLowerCase("id-ID").includes(q))
                );
            }, [pelanggan, searchPelanggan]);

            // ======================================================
            // FILTER TANGGAL JATUH TEMPO DAN URUTAN PELANGGAN
            // ======================================================

            const pelangganTerfilter = useMemo(() => {
                let hasil = [...pelangganTersaring];

                // Semua Tanggal menampilkan seluruh pelanggan, termasuk yang sudah lunas.
                // Pilihan tanggal tertentu menampilkan tagihan belum lunas sampai tanggal tersebut.
                if (filterJatuhTempo !== "semua") {
                    const batasTanggal = Number(filterJatuhTempo);
                    hasil = hasil.filter(p =>
                        !p.lunas && Number(p.jatuhTempo || 10) <= batasTanggal
                    );
                }

                // Urutkan dari tanggal jatuh tempo paling awal
                hasil.sort((a, b) => {
                    const tanggalA = Number(a.jatuhTempo || 10);
                    const tanggalB = Number(b.jatuhTempo || 10);

                    return tanggalA - tanggalB ||
                        String(a.nama || "").localeCompare(String(b.nama || ""));
                });

                return hasil;
            }, [pelangganTersaring, filterJatuhTempo]);

            // Ubah jatuh tempo pada profil, seluruh tagihan bulanan, dan data legacy terkait.
            // Hanya field jatuhTempo yang diperbarui; nominal dan riwayat lunas tetap aman.
            const handleUbahJatuhTempo = async (item) => {
                const tanggalBaru = String(editTempoValue);
                if (!["5", "10", "15", "27"].includes(tanggalBaru)) {
                    alert("Pilih tanggal jatuh tempo yang tersedia: 5, 10, 15, atau 27.");
                    return;
                }
                if (!db || !item.id) return;
                if (tanggalBaru === String(item.jatuhTempo)) {
                    setEditTempoId(null);
                    return;
                }

                const yakin = window.confirm(
                    `Ubah jatuh tempo ${item.nama} menjadi tanggal ${tanggalBaru}? Perubahan berlaku untuk seluruh tagihan pelanggan ini.`
                );
                if (!yakin) return;

                try {
                    const refsUntukDiubah = [db.collection("customerProfiles").doc(item.id)];
                    const billsSnap = await db.collection("customerBills")
                        .where("customerId", "==", item.id).get();
                    billsSnap.docs.forEach(doc => refsUntukDiubah.push(doc.ref));

                    // Sinkronkan juga data lama agar migrasi legacy tidak mengembalikan nilai sebelumnya.
                    const legacySnap = await db.collection("customers").get();
                    legacySnap.docs.forEach(doc => {
                        if (getCustomerId(doc.data()) === item.id) refsUntukDiubah.push(doc.ref);
                    });

                    // Firestore membatasi maksimal 500 operasi per batch; gunakan 400 agar aman.
                    for (let i = 0; i < refsUntukDiubah.length; i += 400) {
                        const batch = db.batch();
                        refsUntukDiubah.slice(i, i + 400).forEach(ref => {
                            batch.update(ref, { jatuhTempo: tanggalBaru });
                        });
                        await batch.commit();
                    }

                    setEditTempoId(null);
                    alert(`Jatuh tempo ${item.nama} berhasil diubah menjadi tanggal ${tanggalBaru}.`);
                } catch (error) {
                    console.error("Gagal mengubah jatuh tempo:", error);
                    alert("Gagal mengubah jatuh tempo: " + error.message);
                }
            };

            // Toggle status lunas hanya pada tagihan bulan yang sedang dipilih.
            const handleToggleLunas = async (item) => {
                if (!db || !item.billId) return;
                try {
                    await db.collection("customerBills").doc(item.billId).update({
                        lunas: !item.lunas,
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                } catch (e) {
                    alert("Gagal update status: " + e.message);
                }
            };

            // Menghapus tagihan bulan aktif saja. Profil pelanggan tetap dipertahankan.
            const handleHapusPelanggan = async (billId, nama) => {
                const konfirmasi = window.confirm(
                    `Hapus tagihan "${nama}" untuk bulan ${bulanAktif}? Data profil pelanggan tetap tersimpan.`
                );
                if (!konfirmasi) return;
                if (!db) return;
                try {
                    await db.collection("customerBills").doc(billId).set({
                        deleted: true,
                        deletedAt: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });
                } catch (e) {
                    alert("Gagal menghapus tagihan: " + e.message);
                }
            };

            // Hapus Pengeluaran dari Cloud
            const handleHapusPengeluaran = async (id, deskripsi) => {
                const konfirmasi = window.confirm(`Hapus catatan pengeluaran "${deskripsi}"?`);
                if (!konfirmasi) return;

                if (!db) return;
                try {
                    await db.collection("expenses").doc(id).delete();
                } catch (e) {
                    alert("Gagal menghapus pengeluaran: " + e.message);
                }
            };

            // Tambah pelanggan ke profil permanen dan buat tagihan bulan aktif.
            const handleTambahPelanggan = async (e) => {
                e.preventDefault();
                if (!formNama.trim()) return;
                if (!db) {
                    alert("Database belum terhubung. Periksa konfigurasi Firebase.");
                    return;
                }
                try {
                    const customerData = {
                        nama: formNama.trim(),
                        alamat: formAlamat.trim() || "-",
                        nominal: Number(formPaket),
                        jatuhTempo: formTempo,
                        noHp: formNoHp.trim(),
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    };
                    const customerId = getCustomerId(customerData);
                    const billId = getBillId(customerId, bulanAktif);

                    await db.collection("customerProfiles").doc(customerId).set({
                        ...customerData,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });

                    await db.collection("customerBills").doc(billId).set({
                        customerId,
                        bulan: bulanAktif,
                        nominal: Number(formPaket),
                        jatuhTempo: formTempo,
                        lunas: false,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true });

                    setFormNama("");
                    setFormAlamat("");
                    setFormNoHp("");
                    setShowModalPelanggan(false);
                } catch (e) {
                    alert("Gagal simpan data: " + e.message);
                }
            };

            // Tambah Pengeluaran
            const handleTambahPengeluaran = async (e) => {
                e.preventDefault();
                if (!formNominal) return;
                try {
                    await db.collection("expenses").add({
                        kategori: formKategori,
                        deskripsi: formDeskripsi || formKategori,
                        nominal: Number(formNominal),
                        tanggal: new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "short" }),
                        bulan: bulanAktif,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    setFormDeskripsi("");
                    setFormNominal("");
                    setShowModalPengeluaran(false);
                } catch (e) {
                    alert("Gagal simpan pengeluaran: " + e.message);
                }
            };

            // Kirim WhatsApp Nota
            const kirimNotaWA = (p) => {
                const text = `*PEMBUKUAN TAGIHAN INTERNET (RT/RW NET)*\n----------------------------------\nPelanggan: *${p.nama}*\nAlamat: ${p.alamat}\nTagihan Bulan: *${bulanAktif}*\nTotal: *${formatRp(p.nominal)}*\nStatus: *${p.lunas ? "SUDAH LUNAS (TERIMA KASIH)" : "BELUM LUNAS (Jatuh Tempo tgl " + p.jatuhTempo + ")"}*\n----------------------------------\n_Harap Melakukan Pembayaran melalui E-Walet:Dana 0821734._`;
                const url = `https://api.whatsapp.com/send?phone=${p.noHp ? p.noHp.replace(/^0/, '62') : ''}&text=${encodeURIComponent(text)}`;
                window.open(url, '_blank');
            };
// ======================================================
// REKAP KEUANGAN BULANAN - CASH BASIS
// ======================================================

const handleDownloadPDF = () => {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        alert("Library PDF belum berhasil dimuat. Periksa koneksi internet.");
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    // Hanya pelanggan yang sudah membayar
    const dataPemasukan = pelanggan.filter(p => p.lunas);

    const totalMasuk = dataPemasukan.reduce(
        (sum, p) => sum + Number(p.nominal || 0), 0
    );

    const totalKeluar = pengeluaran.reduce(
        (sum, p) => sum + Number(p.nominal || 0), 0
    );

    const laba = totalMasuk - totalKeluar;

    const rupiah = (angka) =>
        "Rp " + Number(angka || 0).toLocaleString("id-ID");

    // HEADER LAPORAN
    doc.setFillColor(15, 12, 45);
    doc.rect(0, 0, 210, 42, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.setFont("helvetica", "bold");
    doc.text("BEETLE.NET", 15, 17);

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.text("LAPORAN KEUANGAN BULANAN", 15, 25);
    doc.text("Periode: " + bulanAktif, 15, 32);

    // RINGKASAN
    doc.setTextColor(30, 30, 50);
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("RINGKASAN KEUANGAN", 15, 53);

    doc.autoTable({
        startY: 58,
        head: [["Keterangan", "Nominal"]],
        body: [
            ["Total Pemasukan (Lunas)", rupiah(totalMasuk)],
            ["Total Pengeluaran", rupiah(totalKeluar)],
            ["Laba / Rugi Bersih", rupiah(laba)]
        ],
        theme: "grid",
        headStyles: {
            fillColor: [92, 48, 190],
            textColor: 255
        },
        styles: {
            fontSize: 10,
            cellPadding: 4
        },
        columnStyles: {
            1: { halign: "right" }
        }
    });

    // RINCIAN PEMASUKAN
    let posisiY = doc.lastAutoTable.finalY + 12;

    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("RINCIAN PEMASUKAN", 15, posisiY);

    doc.autoTable({
        startY: posisiY + 5,
        head: [["No", "Nama Pelanggan", "Alamat", "Nominal"]],
        body: dataPemasukan.length
            ? dataPemasukan.map((p, i) => [
                i + 1,
                p.nama || "-",
                p.alamat || "-",
                rupiah(p.nominal)
            ])
            : [["-", "Belum ada pemasukan", "-", rupiah(0)]],
        theme: "striped",
        headStyles: {
            fillColor: [92, 48, 190]
        },
        styles: {
            fontSize: 8,
            cellPadding: 3
        },
        columnStyles: {
            0: { cellWidth: 12 },
            3: { halign: "right" }
        }
    });

    // RINCIAN PENGELUARAN
    posisiY = doc.lastAutoTable.finalY + 12;

    if (posisiY > 245) {
        doc.addPage();
        posisiY = 20;
    }

    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("RINCIAN PENGELUARAN", 15, posisiY);

    doc.autoTable({
        startY: posisiY + 5,
        head: [["No", "Tanggal", "Keterangan", "Kategori", "Nominal"]],
        body: pengeluaran.length
            ? pengeluaran.map((p, i) => [
                i + 1,
                p.tanggal || "-",
                p.deskripsi || "-",
                p.kategori || "-",
                rupiah(p.nominal)
            ])
            : [["-", "-", "Belum ada pengeluaran", "-", rupiah(0)]],
        theme: "striped",
        headStyles: {
            fillColor: [92, 48, 190]
        },
        styles: {
            fontSize: 8,
            cellPadding: 3
        },
        columnStyles: {
            0: { cellWidth: 10 },
            4: { halign: "right" }
        }
    });

    // FOOTER
    const jumlahHalaman = doc.internal.getNumberOfPages();

    for (let i = 1; i <= jumlahHalaman; i++) {
        doc.setPage(i);
        doc.setFontSize(8);
        doc.setTextColor(120);
        doc.text(
            "BEETLE.NET | Laporan Keuangan " + bulanAktif,
            15,
            287
        );
        doc.text(
            "Halaman " + i + " dari " + jumlahHalaman,
            195,
            287,
            { align: "right" }
        );
    }

    const namaFile = "Laporan-BEETLENET-" +
        bulanAktif.replace(/\s+/g, "-") + ".pdf";

    doc.save(namaFile);
};


            return (
                <div className="flex flex-col h-full w-full">
                    {/* Header */}
                    <div className="bg-slate-900 border-b border-slate-800 px-4 py-3 flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold">
                                <i className="fas fa-wifi text-sm"></i>
                            </div>
                            <div>
                                <h1 className="font-bold text-sm text-white leading-none">NetBill Pro</h1>
                                <p className="text-[10px] text-slate-400 mt-0.5">Usaha RT/RW Net</p>
                            </div>
                        </div>
                        <div className="flex items-center space-x-2">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium ${isOnline ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-amber-950 text-amber-400 border border-amber-800'}`}>
                                <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${isOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}></span>
                                {isOnline ? 'Cloud Sync' : 'Connecting'}
                            </span>
                        </div>
                    </div>


{/* PILIH BULAN AKTIF */}
<div className="bg-slate-950 px-4 py-2 border-b border-slate-800 space-y-2 text-xs">

    {/* Pilihan Periode Bulanan */}
    <div className="flex items-center justify-between gap-3">
        <span className="text-slate-400 font-medium shrink-0">
            Bulan Aktif:
        </span>

        <select
            value={bulanAktif}
            onChange={(e) => setBulanAktif(e.target.value)}
            className="w-1/2 max-w-[190px] bg-slate-900 text-blue-400 font-semibold border border-slate-700 rounded-lg px-2.5 py-1.5 focus:outline-none"
        >
            <option value="Desember 2026">Desember 2026</option>
            <option value="Januari 2027">Januari 2027</option>
            <option value="Februari 2027">Februari 2027</option>
            <option value="Maret 2027">Maret 2027</option>
            <option value="April 2027">April 2027</option>
            <option value="Mei 2027">Mei 2027</option>
            <option value="Juni 2027">Juni 2027</option>
            <option value="Juli 2027">Juli 2027</option>
            <option value="Agustus 2027">Agustus 2027</option>
            <option value="September 2027">September 2027</option>
            <option value="Oktober 2027">Oktober 2027</option>
            <option value="November 2027">November 2027</option>
            <option value="Desember 2027">Desember 2027</option>
        </select>
    </div>

    {/* FILTER JATUH TEMPO - KHUSUS HALAMAN TAGIHAN */}
    {activeTab === "pelanggan" && (
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <span className="text-slate-400 font-medium shrink-0 flex items-center gap-2">
                <i className="fas fa-calendar-alt text-purple-400"></i>
                Cek Jatuh Tempo:
            </span>

            <select
                value={filterJatuhTempo}
                onChange={(e) => setFilterJatuhTempo(e.target.value)}
                className="w-1/2 max-w-[190px] bg-slate-900 text-purple-300 font-semibold border border-slate-700 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-purple-500"
            >
                <option value="semua">Semua Tanggal</option>

                {[5, 10, 15, 27].map(tanggal => (
                    <option key={tanggal} value={String(tanggal)}>
                        Tanggal {tanggal}
                    </option>
                ))}
            </select>
        </div>
    )}
</div>
                
                    {/* Body Content */}
                    <div className="flex-1 overflow-y-auto hide-scrollbar p-4 space-y-4">
                        {activeTab === "dashboard" && (
                            <>
                                {/* Card Saldo Utama */}
                                <div className="bg-gradient-to-br from-blue-600 via-indigo-600 to-slate-900 rounded-2xl p-5 shadow-xl text-white relative overflow-hidden">
                                    <div className="relative z-10">
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="text-xs font-medium text-blue-100 uppercase tracking-wider">Laba Bersih (Uang Cash)</span>
                                            <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full backdrop-blur-sm">{bulanAktif}</span>
                                        </div>
                                        <div className="text-3xl font-extrabold tracking-tight my-2">
                                            {formatRp(labaBersih)}
                                        </div>
                                        <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-white/20">
                                            <div>
                                                <div className="text-[11px] text-blue-200 flex items-center">
                                                    <i className="fas fa-arrow-down mr-1 text-emerald-300"></i> Pemasukan (Lunas)
                                                </div>
                                                <div className="text-sm font-bold text-emerald-300 mt-0.5">{formatRp(totalPemasukan)}</div>
                                            </div>
                                            <div>
                                                <div className="text-[11px] text-blue-200 flex items-center">
                                                    <i className="fas fa-arrow-up mr-1 text-rose-300"></i> Pengeluaran
                                                </div>
                                                <div className="text-sm font-bold text-rose-300 mt-0.5">{formatRp(totalPengeluaran)}</div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Ringkasan Status Tagihan */}
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl p-3">
                                        <div className="text-[11px] text-slate-400">Total Pelanggan</div>
                                        <div className="text-xl font-bold text-white mt-1">{pelanggan.length} <span className="text-xs font-normal text-slate-400">Rumah</span></div>
                                        <div className="text-[10px] text-emerald-400 mt-1">
                                            {pelanggan.filter(p=>p.lunas).length} Lunas • {pelanggan.filter(p=>!p.lunas).length} Belum
                                        </div>
                                    </div>
                                    <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl p-3">
                                        <div className="text-[11px] text-slate-400">Potensi Omset</div>
                                        <div className="text-lg font-bold text-blue-400 mt-1">{formatRp(totalPotensi)}</div>
                                        <div className="text-[10px] text-amber-400 mt-1">
                                            Sisa Tagihan: {formatRp(totalPotensi - totalPemasukan)}
                                        </div>
                                    </div>
                                </div>

                                {/* Menu Cepat */}
                                <div className="flex space-x-2">
                                    <button 
                                        onClick={() => setShowModalPelanggan(true)}
                                        className="flex-1 bg-blue-600 hover:bg-blue-500 active:scale-95 transition text-white py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 shadow"
                                    >
                                        <i className="fas fa-user-plus text-xs"></i>
                                        <span>+ Pelanggan</span>
                                    </button>
                                    <button 
                                        onClick={() => setShowModalPengeluaran(true)}
                                        className="flex-1 bg-slate-800 hover:bg-slate-700 active:scale-95 transition text-rose-400 border border-rose-950 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 shadow"
                                    >
                                        <i className="fas fa-receipt text-xs"></i>
                                        <span>+ Pengeluaran</span>
                                    </button>
                                </div>

                                {/* Preview Tagihan Terbaru */}
                                <div>
                                    <div className="flex justify-between items-center mb-2 px-1">
                                        <span className="text-xs font-semibold text-slate-400 uppercase">Pelanggan Bulan Ini</span>
                                        <button onClick={() => setActiveTab("pelanggan")} className="text-xs text-blue-400 hover:underline">Lihat Semua</button>
                                    </div>
                                    <div className="space-y-2">
                                        {pelanggan.slice(0, 5).map(p => (
                                            <div key={p.id} className="bg-slate-800/70 border border-slate-700/50 rounded-xl p-3 flex items-center justify-between">
                                                <div>
                                                    <div className="font-semibold text-sm text-slate-100">{p.nama}</div>
                                                    <div className="text-[11px] text-slate-400">{p.alamat} • Tempo Tgl {p.jatuhTempo}</div>
                                                </div>
                                                <div className="text-right flex items-center space-x-2">
                                                    <span className="text-xs font-bold text-slate-200">{formatRp(p.nominal)}</span>
                                                    <button 
                                                        onClick={() => handleToggleLunas(p)}
                                                        className={`text-[10px] font-bold px-2.5 py-1 rounded-full transition ${p.lunas ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-rose-950 text-rose-400 border border-rose-800'}`}
                                                    >
                                                        {p.lunas ? 'LUNAS' : 'BELUM'}
                                                    </button>
                                                    <button
                                                        onClick={() => handleHapusPelanggan(p.billId, p.nama)}
                                                        title="Hapus Tagihan"
                                                        className="text-slate-500 hover:text-rose-400 p-1 transition"
                                                    >
                                                        <i className="fas fa-trash-alt text-xs"></i>
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </>
                        )}

                        {activeTab === "pelanggan" && (
                            <div className="space-y-3">
                                <div className="flex justify-between items-center px-1">
                                    <div>
                                        <h2 className="font-bold text-sm text-white">
                                            Daftar Tagihan ({pelangganTerfilter.length})
                                        </h2>
                                        <p className="text-[10px] text-slate-400 mt-1">Bulan: {bulanAktif}</p>
                                    </div>
                                    <button
                                        onClick={() => setShowModalPelanggan(true)}
                                        className="bg-blue-600 text-white text-xs px-3 py-1.5 rounded-lg font-semibold flex items-center space-x-1"
                                    >
                                        <i className="fas fa-plus"></i>
                                        <span>Tambah</span>
                                    </button>
                                </div>

                                <div className="relative">
                                    <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-xs"></i>
                                    <input
                                        type="search"
                                        value={searchPelanggan}
                                        onChange={e => setSearchPelanggan(e.target.value)}
                                        placeholder="Cari nama, alamat, atau nomor WhatsApp..."
                                        className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-10 py-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                                    />
                                    {searchPelanggan && (
                                        <button
                                            onClick={() => setSearchPelanggan("")}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                                            aria-label="Hapus pencarian"
                                        >
                                            <i className="fas fa-times-circle"></i>
                                        </button>
                                    )}
                                </div>

                                {pelangganTerfilter.length === 0 ? (
                                   <div className="text-center py-12 text-slate-500 text-xs">
                                        {pelanggan.length === 0
                                            ? `Belum ada tagihan di bulan ${bulanAktif}. Profil pelanggan tetap tersimpan untuk bulan berikutnya.`
                                            : pelangganTersaring.length === 0
                                                ? `Pelanggan "${searchPelanggan}" tidak ditemukan pada bulan ${bulanAktif}.`
                                                : `Tidak ada tagihan belum lunas dengan jatuh tempo sampai tanggal ${filterJatuhTempo} pada bulan ${bulanAktif}.`}
                                    </div>
                                ) : (
                                    pelangganTerfilter.map(p => (
                                        <div
                                                key={p.billId}
                                                className={`rounded-xl p-3.5 space-y-2 border transition-all duration-300 ${
                                                    getStatusJatuhTempo(p) === "terlambat"
                                                        ? "bg-gradient-to-br from-rose-950/70 to-red-950/50 border-rose-700/60"
                                                        : getStatusJatuhTempo(p) === "pengingat"
                                                            ? "bg-gradient-to-br from-amber-950/70 to-yellow-950/50 border-amber-600/60"
                                                            : "bg-slate-800/80 border-slate-700/60"
                                                }`}
                                            >
                                            <div className="flex justify-between items-start">
                                                <div className="min-w-0 pr-2">
                                                    <div className="font-bold text-slate-100 text-sm break-words">{p.nama}</div>
                                                    <div className="text-[11px] text-slate-400">{p.alamat}</div>
                                                    {p.noHp && <div className="text-[10px] text-slate-500 mt-0.5">{p.noHp}</div>}
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <div className="font-extrabold text-blue-400 text-sm">{formatRp(p.nominal)}</div>
                                                    <div className="text-[10px] text-slate-400">Jatuh Tempo: Tgl {p.jatuhTempo}</div>
                                                </div>
                                            </div>

                                            <div className="flex justify-end">
                                                {editTempoId === p.id ? (
                                                    <div className="flex items-center gap-2 w-full">
                                                        <select
                                                            value={editTempoValue}
                                                            onChange={e => setEditTempoValue(e.target.value)}
                                                            className="flex-1 min-w-0 bg-slate-900 text-slate-200 text-xs border border-slate-600 rounded-lg px-2 py-1.5"
                                                        >
                                                            <option value="5">Tanggal 5</option>
                                                            <option value="10">Tanggal 10</option>
                                                            <option value="15">Tanggal 15</option>
                                                            <option value="27">Tanggal 27</option>
                                                        </select>
                                                        <button
                                                            onClick={() => handleUbahJatuhTempo(p)}
                                                            className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg px-3 py-1.5"
                                                        >Simpan</button>
                                                        <button
                                                            onClick={() => setEditTempoId(null)}
                                                            className="text-xs text-slate-300 bg-slate-700 hover:bg-slate-600 rounded-lg px-3 py-1.5"
                                                        >Batal</button>
                                                    </div>
                                                ) : (
                                                    <button
                                                        onClick={() => {
                                                            setEditTempoId(p.id);
                                                            setEditTempoValue(String(p.jatuhTempo || "10"));
                                                        }}
                                                        className="text-[11px] text-purple-300 hover:text-purple-200 flex items-center gap-1"
                                                    >
                                                        <i className="fas fa-edit"></i>
                                                        Ubah Jatuh Tempo
                                                    </button>
                                                )}
                                            </div>

                                            <div className="flex items-center justify-between pt-2 border-t border-slate-700/60">
                                                <div className="flex items-center space-x-3">
                                                    <button
                                                        onClick={() => kirimNotaWA(p)}
                                                        className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center space-x-1"
                                                    >
                                                        <i className="fab fa-whatsapp"></i>
                                                        <span>Kirim Nota</span>
                                                    </button>
                                                    <button
                                                        onClick={() => handleHapusPelanggan(p.billId, p.nama)}
                                                        className="text-xs text-rose-400 hover:text-rose-300 flex items-center space-x-1 transition"
                                                    >
                                                        <i className="fas fa-trash-alt text-[11px]"></i>
                                                        <span>Hapus Tagihan</span>
                                                    </button>
                                                </div>
                                                <button
                                                    onClick={() => handleToggleLunas(p)}
                                                    className={`text-xs font-semibold px-3 py-1 rounded-lg transition ${p.lunas ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300'}`}
                                                >
                                                    {p.lunas ? '✓ Lunas' : 'Tandai Lunas'}
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

                        {activeTab === "pengeluaran" && (
                            <div className="space-y-3">
                                <div className="flex justify-between items-center px-1">
                                    <h2 className="font-bold text-sm text-white">Catatan Pengeluaran ({pengeluaran.length})</h2>
                                    <button 
                                        onClick={() => setShowModalPengeluaran(true)}
                                        className="bg-rose-600 text-white text-xs px-3 py-1.5 rounded-lg font-semibold flex items-center space-x-1"
                                    >
                                        <i className="fas fa-plus"></i>
                                        <span>Catat</span>
                                    </button>
                                </div>

                                {pengeluaran.length === 0 ? (
                                    <div className="text-center py-12 text-slate-500 text-xs">
                                        Belum ada catatan pengeluaran di bulan {bulanAktif}.
                                    </div>
                                ) : (
                                    pengeluaran.map(item => (
                                        <div key={item.id} className="bg-slate-800/80 border border-slate-700/60 rounded-xl p-3 flex justify-between items-center">
                                            <div>
                                                <div className="font-bold text-slate-100 text-sm">{item.deskripsi}</div>
                                                <div className="text-[10px] text-slate-400">{item.tanggal} • <span className="text-rose-400 font-medium">{item.kategori}</span></div>
                                            </div>
                                            <div className="flex items-center space-x-3">
                                                <div className="font-extrabold text-rose-400 text-sm">
                                                    -{formatRp(item.nominal)}
                                                </div>
                                                <button
                                                    onClick={() => handleHapusPengeluaran(item.id, item.deskripsi)}
                                                    title="Hapus Pengeluaran"
                                                    className="text-slate-500 hover:text-rose-400 p-1 transition"
                                                >
                                                    <i className="fas fa-trash-alt text-xs"></i>
                                                </button>
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        )}

{activeTab === "laporan" && (
    <div className="space-y-4">

        <div className="flex justify-between items-center">
            <div>
                <h2 className="font-bold text-lg text-white">
                    Laporan Keuangan
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                    Rekap keuangan BEETLE.NET
                </p>
            </div>

            <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-purple-600/30 text-purple-300">
                <i className="fas fa-chart-pie text-lg"></i>
            </div>
        </div>

        <div className="glass-card p-4 space-y-2">
            <div className="text-xs text-slate-400">
                Periode Laporan
            </div>

            <div className="font-bold text-white text-lg">
                {bulanAktif}
            </div>

            <p className="text-[10px] text-purple-300">
                <i className="fas fa-info-circle mr-1"></i>
                Perhitungan menggunakan Cash Basis
            </p>
        </div>

        <div className="grid grid-cols-2 gap-3">

            <div className="glass-card p-3">
                <div className="text-xs text-slate-400">
                    Pemasukan
                </div>

                <div className="text-lg font-bold text-emerald-400 mt-2">
                    {formatRp(totalPemasukan)}
                </div>

                <div className="text-[10px] text-slate-400 mt-1">
                    {pelanggan.filter(p => p.lunas).length} pembayaran lunas
                </div>
            </div>

            <div className="glass-card p-3">
                <div className="text-xs text-slate-400">
                    Pengeluaran
                </div>

                <div className="text-lg font-bold text-rose-400 mt-2">
                    {formatRp(totalPengeluaran)}
                </div>

                <div className="text-[10px] text-slate-400 mt-1">
                    {pengeluaran.length} transaksi
                </div>
            </div>

        </div>

        <div className="glass-card p-4">
            <div className="text-xs text-slate-400">
                Laba Bersih
            </div>

            <div className="text-2xl font-extrabold text-purple-300 mt-2">
                {formatRp(labaBersih)}
            </div>

            <div className="text-xs text-slate-400 mt-2">
                Pemasukan dikurangi pengeluaran
            </div>
        </div>

        <div className="glass-card p-4 space-y-3">

            <h3 className="font-bold text-sm">
                Rincian Pembayaran
            </h3>

            {pelanggan.filter(p => p.lunas).length === 0 ? (
                <p className="text-xs text-slate-400">
                    Belum ada pembayaran lunas.
                </p>
            ) : (
                pelanggan.filter(p => p.lunas).map(p => (
                    <div key={p.billId}
                        className="flex justify-between items-center border-b border-white/10 pb-2">

                        <div>
                            <div className="text-sm font-semibold">
                                {p.nama}
                            </div>
                            <div className="text-[10px] text-slate-400">
                                {p.alamat}
                            </div>
                        </div>

                        <div className="text-sm font-bold text-emerald-400">
                            {formatRp(p.nominal)}
                        </div>
                    </div>
                ))
            )}

        </div>

        <button
            onClick={handleDownloadPDF}
            className="w-full pdf-button py-3 rounded-xl font-bold text-white">

            <i className="fas fa-file-pdf mr-2"></i>
            Download Laporan PDF

        </button>

    </div>
)}

                    </div>

                    {/* Bottom Navigation */}
                    <div className="bg-slate-900 border-t border-slate-800 px-6 py-2 flex justify-between items-center text-xs">
                        <button 
                            onClick={() => setActiveTab("dashboard")} 
                            className={`flex flex-col items-center space-y-1 ${activeTab === 'dashboard' ? 'text-blue-500 font-bold' : 'text-slate-400'}`}
                        >
                            <i className="fas fa-chart-pie text-base"></i>
                            <span className="text-[10px]">Dashboard</span>
                        </button>
                        <button 
                            onClick={() => setActiveTab("pelanggan")} 
                            className={`flex flex-col items-center space-y-1 ${activeTab === 'pelanggan' ? 'text-blue-500 font-bold' : 'text-slate-400'}`}
                        >
                            <i className="fas fa-users text-base"></i>
                            <span className="text-[10px]">Tagihan</span>
                        </button>
                        <button 
                            onClick={() => setActiveTab("pengeluaran")} 
                            className={`flex flex-col items-center space-y-1 ${activeTab === 'pengeluaran' ? 'text-blue-500 font-bold' : 'text-slate-400'}`}
                        >
                            <i className="fas fa-receipt text-base"></i>
                            <span className="text-[10px]">Pengeluaran</span>
                        </button>
                        <button
                            onClick={() => setActiveTab("laporan")}
                            className={`flex flex-col items-center space-y-1 ${
                                activeTab === "laporan"
                                ? "text-purple-400 font-bold"
                                : "text-slate-400"
                            }`}
                        >
                            <i className="fas fa-chart-line text-base"></i>
                            <span className="text-[10px]">Laporan</span>
                        </button>

                    </div>

                    {/* Modal Tambah Pelanggan */}
                    {showModalPelanggan && (
                        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                            <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl">
                                <div className="flex justify-between items-center">
                                    <h3 className="font-bold text-white text-base">Tambah Pelanggan</h3>
                                    <button onClick={() => setShowModalPelanggan(false)} className="text-slate-400 hover:text-white">
                                        <i className="fas fa-times"></i>
                                    </button>
                                </div>
                                <form onSubmit={handleTambahPelanggan} className="space-y-3">
                                    <div>
                                        <label className="text-[11px] text-slate-400 block mb-1">Nama Pelanggan *</label>
                                        <input 
                                            type="text" 
                                            required
                                            value={formNama} 
                                            onChange={e => setFormNama(e.target.value)} 
                                            placeholder="Contoh: Budi Santoso"
                                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[11px] text-slate-400 block mb-1">Alamat / Blok Rumah</label>
                                        <input 
                                            type="text" 
                                            value={formAlamat} 
                                            onChange={e => setFormAlamat(e.target.value)} 
                                            placeholder="Contoh: RT 03 / RW 05"
                                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[11px] text-slate-400 block mb-1">Pilihan Paket Tagihan</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            {PAKET_LIST.map(pkt => (
                                                <button
                                                    key={pkt.id}
                                                    type="button"
                                                    onClick={() => setFormPaket(pkt.harga)}
                                                    className={`py-2 px-2.5 rounded-lg text-xs font-semibold border text-center transition ${formPaket === pkt.harga ? 'bg-blue-600 border-blue-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}
                                                >
                                                    <div>{formatRp(pkt.harga)}</div>
                                                    <div className="text-[9px] opacity-75">{pkt.nama}</div>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[11px] text-slate-400 block mb-1">Jatuh Tempo</label>
                                            <select 
                                                value={formTempo} 
                                                onChange={e => setFormTempo(e.target.value)}
                                                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none"
                                            >
                                                <option value="5">Tgl 5</option>
                                                <option value="10">Tgl 10</option>
                                                <option value="15">Tgl 15</option>
                                                <option value="27">Tgl 27</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="text-[11px] text-slate-400 block mb-1">No. WhatsApp</label>
                                            <input 
                                                type="text" 
                                                value={formNoHp} 
                                                onChange={e => setFormNoHp(e.target.value)} 
                                                placeholder="0812xxxx"
                                                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                                            />
                                        </div>
                                    </div>
                                    <div className="pt-2">
                                        <button 
                                            type="submit" 
                                            className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 rounded-xl text-xs shadow-lg transition active:scale-98"
                                        >
                                            Simpan ke Cloud
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </div>
                    )}

                    {/* Modal Tambah Pengeluaran */}
                    {showModalPengeluaran && (
                        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                            <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-sm p-5 space-y-4 shadow-2xl">
                                <div className="flex justify-between items-center">
                                    <h3 className="font-bold text-white text-base">Catat Pengeluaran</h3>
                                    <button onClick={() => setShowModalPengeluaran(false)} className="text-slate-400 hover:text-white">
                                        <i className="fas fa-times"></i>
                                    </button>
                                </div>
                                <form onSubmit={handleTambahPengeluaran} className="space-y-3">
                                    <div>
                                        <label className="text-[11px] text-slate-400 block mb-1">Kategori Pengeluaran</label>
                                        <select 
                                            value={formKategori} 
                                            onChange={e => setFormKategori(e.target.value)}
                                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none"
                                        >
                                            <option value="Bandwidth ISP">Bandwidth ISP (Induk)</option>
                                            <option value="Alat/Kabel">Pembelian Alat / Kabel</option>
                                            <option value="Jasa Teknisi">Jasa Teknisi / Perbaikan</option>
                                            <option value="Listrik">Listrik & Server</option>
                                            <option value="Lainnya">Operasional Lainnya</option>
                                        </select>
                                    </div>
                                    <div>
                                        <label className="text-[11px] text-slate-400 block mb-1">Keterangan Barang/Jasa</label>
                                        <input 
                                            type="text" 
                                            value={formDeskripsi} 
                                            onChange={e => setFormDeskripsi(e.target.value)} 
                                            placeholder="Contoh: Kabel Dropcore 1 Roll"
                                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[11px] text-slate-400 block mb-1">Nominal (Rp) *</label>
                                        <input 
                                            type="number" 
                                            required
                                            value={formNominal} 
                                            onChange={e => setFormNominal(e.target.value)} 
                                            placeholder="Contoh: 350000"
                                            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500"
                                        />
                                    </div>
                                    <div className="pt-2">
                                        <button 
                                            type="submit" 
                                            className="w-full bg-rose-600 hover:bg-rose-500 text-white font-bold py-2.5 rounded-xl text-xs shadow-lg transition active:scale-98"
                                        >
                                            Simpan Pengeluaran
                                        </button>
                                    </div>
                                </form>
                            </div>
                        </div>
                    )}
                </div>
            );
        }


const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);

import { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  DoorOpen,
  Download,
  Edit3,
  FileText,
  Printer,
  QrCode,
  Search,
  Trash2,
  Utensils,
  Wand2,
  X,
} from 'lucide-react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getCirclesForSubDivision, sanitizeDocId } from '../../data/defaults';
import { useFirebase } from '../../context/FirebaseContext';
import { useToast } from '../../context/ToastContext';
import { recordActivityLog, resolveActivityActor } from '../../lib/activityLogger';
import { downloadCsv } from '../../lib/emailHelper';
import { db, handleFirestoreError } from '../../lib/firebase';
import {
  FOOD_RECIPIENT_LABELS,
  generateFoodCouponRegisterPdf,
  generateFoodCouponTicketsPdf,
  generateRoomAllocationMasterPdf,
  generateRoomDoorPlacardsPdf,
  ROOM_CATEGORY_LABELS,
} from '../../lib/arrangementsPdf';
import {
  OperationType,
  type DistrictOfficialRecord,
  type FoodCouponAllocationRecord,
  type FoodCouponDistributionStatus,
  type FoodCouponRecipientGroup,
  type JudgeAccountRecord,
  type PortalConfig,
  type RoomAllocationCategory,
  type RoomAllocationRecord,
  type RoomAllocationStatus,
  type RoomGenderRestriction,
  type StudentEntry,
} from '../../types/sports';

type ArrangementsView = 'overview' | 'rooms' | 'food';

const BUILDING_PRESETS = [
  'Main School Building',
  'North Wing Classrooms',
  'South Wing Classrooms',
  'Ground Pavilion / Tent Zone',
  'Girls Hostel / Rest Wing',
  'Boys Rest Wing',
  'Administrative / DPSC Block',
  'VIP Guest House',
];

const FLOOR_PRESETS = ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', 'Open Ground Pavilion'];

const COUNTER_PRESETS = [
  'Counter 1 — Participants (North Gate)',
  'Counter 2 — Participants (South Gate)',
  'Counter 3 — Co-Ordinators & Escorts',
  'Counter 4 — Officials & Judges Dining',
  'VIP Hospitality Lounge',
];

const MEAL_DAY_OPTIONS = ['Day 1 (Sports Day)', 'Day 2 (Finals)', 'Both Days (Consolidated)', 'Pre-Meet Evening'];

const ROOM_STATUS_LABELS: Record<RoomAllocationStatus, string> = {
  planned: 'Planned',
  ready: 'Ready',
  occupied: 'Occupied',
};

const FOOD_STATUS_LABELS: Record<FoodCouponDistributionStatus, string> = {
  planned: 'Planned',
  printed: 'Printed',
  handed_over: 'Handed Over',
};

interface PreSportsArrangementsPanelProps {
  portalConfig: PortalConfig;
  students: StudentEntry[];
  officials: DistrictOfficialRecord[];
  judges: JudgeAccountRecord[];
  roomAllocations: RoomAllocationRecord[];
  foodCouponAllocations: FoodCouponAllocationRecord[];
}

function clampInt(val: number | string, min: number, max: number): number {
  const n = Math.floor(Number(val) || 0);
  if (Number.isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function PreSportsArrangementsPanel({
  portalConfig,
  students,
  officials,
  judges,
  roomAllocations,
  foodCouponAllocations,
}: PreSportsArrangementsPanelProps) {
  const { user, isAdmin, isSiOfficial } = useFirebase();
  const { showToast: rawShowToast } = useToast();
  const showToast = (title: string, variant: 'success' | 'info' | 'warning' | 'error' = 'success') => {
    rawShowToast({ title, variant });
  };

  const [view, setView] = useState<ArrangementsView>('overview');
  const [busy, setBusy] = useState(false);

  // ======================== LIVE HEADCOUNT INTELLIGENCE ========================
  const subDivisions = portalConfig.panchayats;

  const subDivStats = useMemo(() => {
    return subDivisions.map((sub) => {
      const subStudents = students.filter((s) => s.panchayatId === sub.id);
      const boys = subStudents.filter((s) => s.gender === 'Boys').length;
      const girls = subStudents.filter((s) => s.gender === 'Girls').length;

      // Circle-wise student breakdown inside this Sub-Division
      const circleCountMap = new Map<string, { total: number; boys: number; girls: number }>();
      for (const s of subStudents) {
        const cName = (s.circleName || 'Unassigned Circle').trim().toUpperCase();
        const prev = circleCountMap.get(cName) || { total: 0, boys: 0, girls: 0 };
        prev.total += 1;
        if (s.gender === 'Boys') prev.boys += 1;
        else prev.girls += 1;
        circleCountMap.set(cName, prev);
      }

      const assignedRooms = roomAllocations.filter((r) => r.subDivisionId === sub.id);
      const roomCapacity = assignedRooms.reduce((acc, r) => acc + (r.capacity || 0), 0);
      const roomAllocated = assignedRooms.reduce((acc, r) => acc + (r.allocatedCount || 0), 0);

      const assignedFood = foodCouponAllocations.filter((f) => f.subDivisionId === sub.id);
      const lunchAllocated = assignedFood.reduce((acc, f) => acc + (f.lunchCount || 0), 0);
      const totalCoupons = assignedFood.reduce((acc, f) => acc + (f.totalCoupons || 0), 0);

      return {
        sub,
        totalStudents: subStudents.length,
        boys,
        girls,
        circleCountMap,
        activeCirclesCount: circleCountMap.size,
        roomCount: assignedRooms.length,
        roomCapacity,
        roomAllocated,
        foodPacketCount: assignedFood.length,
        lunchAllocated,
        totalCoupons,
      };
    });
  }, [subDivisions, students, roomAllocations, foodCouponAllocations]);

  const districtWideSummary = useMemo(() => {
    const totalRooms = roomAllocations.length;
    const totalRoomCapacity = roomAllocations.reduce((s, r) => s + (r.capacity || 0), 0);
    const readyRooms = roomAllocations.filter((r) => r.status === 'ready' || r.status === 'occupied').length;

    const totalBreakfast = foodCouponAllocations.reduce((s, f) => s + (f.breakfastCount || 0), 0);
    const totalLunch = foodCouponAllocations.reduce((s, f) => s + (f.lunchCount || 0), 0);
    const totalTiffin = foodCouponAllocations.reduce((s, f) => s + (f.tiffinSnacksCount || 0), 0);
    const totalTea = foodCouponAllocations.reduce((s, f) => s + (f.teaWaterCount || 0), 0);
    const totalFoodCoupons = foodCouponAllocations.reduce((s, f) => s + (f.totalCoupons || 0), 0);
    const handedOverPackets = foodCouponAllocations.filter((f) => f.distributionStatus === 'handed_over').length;

    const activeOfficials = officials.filter((o) => o.active).length;
    const activeJudges = judges.filter((j) => j.active).length;

    return {
      totalRooms,
      totalRoomCapacity,
      readyRooms,
      totalBreakfast,
      totalLunch,
      totalTiffin,
      totalTea,
      totalFoodCoupons,
      handedOverPackets,
      activeOfficials,
      activeJudges,
    };
  }, [roomAllocations, foodCouponAllocations, officials, judges]);

  // ======================== ROOM ALLOCATION STATE ========================
  const [roomEditingId, setRoomEditingId] = useState<string | null>(null);
  const [roomBuilding, setRoomBuilding] = useState(BUILDING_PRESETS[0]);
  const [roomNumber, setRoomNumber] = useState('');
  const [roomFloor, setRoomFloor] = useState(FLOOR_PRESETS[0]);
  const [roomCategory, setRoomCategory] = useState<RoomAllocationCategory>('boys_rest');
  const [roomSubDivId, setRoomSubDivId] = useState<string>(subDivisions[0]?.id || 'ALL');
  const [roomSelectedCircles, setRoomSelectedCircles] = useState<string[]>([]);
  const [roomGender, setRoomGender] = useState<RoomGenderRestriction>('Boys');
  const [roomCapacity, setRoomCapacity] = useState<number>(40);
  const [roomAllocatedCount, setRoomAllocatedCount] = useState<number>(0);
  const [roomInCharge, setRoomInCharge] = useState('');
  const [roomPhone, setRoomPhone] = useState('');
  const [roomFacilities, setRoomFacilities] = useState('Drinking Water, Fans, Floor Mats, Washroom Access');
  const [roomRemarks, setRoomRemarks] = useState('');
  const [roomStatus, setRoomStatus] = useState<RoomAllocationStatus>('planned');

  const [roomSubFilter, setRoomSubFilter] = useState<string>('ALL_FILTER');
  const [roomCategoryFilter, setRoomCategoryFilter] = useState<'ALL' | RoomAllocationCategory>('ALL');
  const [roomStatusFilter, setRoomStatusFilter] = useState<'ALL' | RoomAllocationStatus>('ALL');
  const [roomSearch, setRoomSearch] = useState('');
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(null);

  const selectedRoomSubDivObj = useMemo(
    () => subDivisions.find((s) => s.id === roomSubDivId) || null,
    [subDivisions, roomSubDivId]
  );

  const availableCirclesForRoomSubDiv = useMemo(() => {
    if (roomSubDivId === 'ALL') return [];
    const subName = selectedRoomSubDivObj?.name || roomSubDivId;
    const presetCircles = getCirclesForSubDivision(subName);
    const liveCircles = Array.from(
      new Set(
        students
          .filter((s) => s.panchayatId === roomSubDivId && s.circleName)
          .map((s) => (s.circleName || '').trim().toUpperCase())
      )
    );
    return Array.from(new Set([...presetCircles, ...liveCircles])).sort();
  }, [roomSubDivId, selectedRoomSubDivObj, students]);

  const liveMatchingStudentsForRoomForm = useMemo(() => {
    if (roomSubDivId === 'ALL') return 0;
    return students.filter((s) => {
      if (s.panchayatId !== roomSubDivId) return false;
      if (roomGender === 'Boys' && s.gender !== 'Boys') return false;
      if (roomGender === 'Girls' && s.gender !== 'Girls') return false;
      if (roomSelectedCircles.length > 0) {
        const stuCircle = (s.circleName || '').trim().toUpperCase();
        return roomSelectedCircles.includes(stuCircle);
      }
      return true;
    }).length;
  }, [students, roomSubDivId, roomGender, roomSelectedCircles]);

  const handleRoomSubDivChange = (newSubId: string) => {
    setRoomSubDivId(newSubId);
    setRoomSelectedCircles([]);
    const found = subDivisions.find((s) => s.id === newSubId);
    if (found) {
      if (!roomEditingId) {
        setRoomInCharge(found.convenorName || '');
        setRoomPhone(found.convenorPhone || '');
      }
    } else if (!roomEditingId) {
      setRoomInCharge('');
      setRoomPhone('');
    }
  };

  const handleRoomCategoryChange = (cat: RoomAllocationCategory) => {
    setRoomCategory(cat);
    if (cat === 'boys_rest') setRoomGender('Boys');
    else if (cat === 'girls_rest') setRoomGender('Girls');
    else if (cat === 'officials' || cat === 'judges' || cat === 'vip_dignitaries' || cat === 'coordinators') {
      setRoomGender('Officials');
    } else {
      setRoomGender('Mixed');
    }
  };

  const toggleRoomCircle = (circle: string) => {
    setRoomSelectedCircles((prev) =>
      prev.includes(circle) ? prev.filter((c) => c !== circle) : prev.length < 25 ? [...prev, circle] : prev
    );
  };

  const resetRoomForm = () => {
    setRoomEditingId(null);
    setRoomBuilding(BUILDING_PRESETS[0]);
    setRoomNumber('');
    setRoomFloor(FLOOR_PRESETS[0]);
    setRoomCategory('boys_rest');
    const firstSub = subDivisions[0];
    setRoomSubDivId(firstSub?.id || 'ALL');
    setRoomSelectedCircles([]);
    setRoomGender('Boys');
    setRoomCapacity(40);
    setRoomAllocatedCount(0);
    setRoomInCharge(firstSub?.convenorName || '');
    setRoomPhone(firstSub?.convenorPhone || '');
    setRoomFacilities('Drinking Water, Fans, Floor Mats, Washroom Access');
    setRoomRemarks('');
    setRoomStatus('planned');
  };

  const handleEditRoom = (room: RoomAllocationRecord) => {
    setRoomEditingId(room.id);
    setRoomBuilding(room.buildingOrBlock);
    setRoomNumber(room.roomNumber);
    setRoomFloor(room.floor || '');
    setRoomCategory(room.category);
    setRoomSubDivId(room.subDivisionId);
    setRoomSelectedCircles(room.circleNames || []);
    setRoomGender(room.genderRestriction);
    setRoomCapacity(room.capacity);
    setRoomAllocatedCount(room.allocatedCount);
    setRoomInCharge(room.coordinatorOrInCharge || '');
    setRoomPhone(room.contactPhone || '');
    setRoomFacilities(room.facilities || '');
    setRoomRemarks(room.remarks || '');
    setRoomStatus(room.status);
    setView('rooms');
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const cleanBuilding = roomBuilding.trim().slice(0, 100);
    const cleanRoomNo = roomNumber.trim().slice(0, 40);
    if (cleanBuilding.length < 2 || cleanRoomNo.length < 1) {
      showToast('Enter both Building/Block name (min 2 chars) and Room Number.', 'error');
      return;
    }

    const subName =
      roomSubDivId === 'ALL'
        ? 'All Sub-Divisions (District)'
        : (subDivisions.find((s) => s.id === roomSubDivId)?.name || roomSubDivId).slice(0, 100);

    const payloadBase = {
      buildingOrBlock: cleanBuilding,
      roomNumber: cleanRoomNo,
      floor: roomFloor.trim().slice(0, 40),
      category: roomCategory,
      subDivisionId: roomSubDivId.slice(0, 48),
      subDivisionName: subName,
      circleNames: roomSelectedCircles.slice(0, 25).map((c) => c.slice(0, 80)),
      genderRestriction: roomGender,
      capacity: clampInt(roomCapacity, 0, 1000),
      allocatedCount: clampInt(roomAllocatedCount, 0, 1000),
      coordinatorOrInCharge: roomInCharge.trim().slice(0, 120),
      contactPhone: roomPhone.trim().slice(0, 24),
      facilities: roomFacilities.trim().slice(0, 240),
      remarks: roomRemarks.trim().slice(0, 300),
      status: roomStatus,
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    };

    setBusy(true);
    try {
      const actor = resolveActivityActor({ user, isAdmin, isSiOfficial });
      if (roomEditingId) {
        await updateDoc(doc(db, 'roomAllocations', roomEditingId), payloadBase);
        if (actor) {
          void recordActivityLog({
            actor,
            actionType: 'config_updated',
            title: `Updated Room Allocation: ${cleanRoomNo}`,
            details: `${cleanBuilding} · ${subName} (${ROOM_CATEGORY_LABELS[roomCategory]}) · Alloc ${payloadBase.allocatedCount}/${payloadBase.capacity}`,
          });
        }
        showToast(`Room ${cleanRoomNo} updated.`, 'success');
      } else {
        const docId = sanitizeDocId(`room_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        await setDoc(doc(db, 'roomAllocations', docId), {
          ...payloadBase,
          createdAt: serverTimestamp(),
        });
        if (actor) {
          void recordActivityLog({
            actor,
            actionType: 'config_updated',
            title: `Allocated Room: ${cleanRoomNo}`,
            details: `${cleanBuilding} · ${subName} (${ROOM_CATEGORY_LABELS[roomCategory]})`,
          });
        }
        showToast(`Room ${cleanRoomNo} added to allocation plan.`, 'success');
      }
      resetRoomForm();
    } catch (err) {
      handleFirestoreError(err, roomEditingId ? OperationType.UPDATE : OperationType.CREATE, 'roomAllocations');
    } finally {
      setBusy(false);
    }
  };

  const handleCycleRoomStatus = async (room: RoomAllocationRecord) => {
    if (!user) return;
    const nextStatus: RoomAllocationStatus =
      room.status === 'planned' ? 'ready' : room.status === 'ready' ? 'occupied' : 'planned';
    setBusy(true);
    try {
      await updateDoc(doc(db, 'roomAllocations', room.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      showToast(`${room.roomNumber} marked as ${ROOM_STATUS_LABELS[nextStatus]}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `roomAllocations/${room.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRoom = async (room: RoomAllocationRecord) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'roomAllocations', room.id));
      setConfirmDeleteRoomId(null);
      if (roomEditingId === room.id) resetRoomForm();
      showToast(`Removed ${room.roomNumber} (${room.buildingOrBlock}).`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `roomAllocations/${room.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAutoPlanRooms = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const batch = writeBatch(db);
      let created = 0;
      let roomNumCounter = 101;

      const existingKeys = new Set(
        roomAllocations.map((r) => `${r.subDivisionId}__${r.category}`)
      );

      for (const stat of subDivStats) {
        const subCircles = Array.from(stat.circleCountMap.keys()).slice(0, 25);
        // Boys Rest Room
        if (!existingKeys.has(`${stat.sub.id}__boys_rest`)) {
          const boysCap = Math.max(30, Math.ceil((stat.boys || 25) * 1.25));
          const id = sanitizeDocId(`room_auto_${stat.sub.code.toLowerCase()}_boys_${Date.now().toString(36)}`);
          batch.set(doc(db, 'roomAllocations', id), {
            buildingOrBlock: 'Boys Rest Wing',
            roomNumber: `Room ${roomNumCounter++}`,
            floor: 'Ground Floor',
            category: 'boys_rest' as RoomAllocationCategory,
            subDivisionId: stat.sub.id,
            subDivisionName: stat.sub.name,
            circleNames: subCircles,
            genderRestriction: 'Boys' as RoomGenderRestriction,
            capacity: boysCap,
            allocatedCount: stat.boys,
            coordinatorOrInCharge: (stat.sub.convenorName || `${stat.sub.name} Co-Ordinator`).slice(0, 120),
            contactPhone: (stat.sub.convenorPhone || '').slice(0, 24),
            facilities: 'Drinking Water, Floor Mats, Ceiling Fans, Boys Washroom',
            remarks: 'Auto-planned from live participant count',
            status: 'planned' as RoomAllocationStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: user.uid,
          });
          created++;
        }

        // Girls Rest Room
        if (!existingKeys.has(`${stat.sub.id}__girls_rest`)) {
          const girlsCap = Math.max(30, Math.ceil((stat.girls || 25) * 1.25));
          const id = sanitizeDocId(`room_auto_${stat.sub.code.toLowerCase()}_girls_${Date.now().toString(36)}`);
          batch.set(doc(db, 'roomAllocations', id), {
            buildingOrBlock: 'Girls Hostel / Rest Wing',
            roomNumber: `Room ${roomNumCounter++}`,
            floor: '1st Floor',
            category: 'girls_rest' as RoomAllocationCategory,
            subDivisionId: stat.sub.id,
            subDivisionName: stat.sub.name,
            circleNames: subCircles,
            genderRestriction: 'Girls' as RoomGenderRestriction,
            capacity: girlsCap,
            allocatedCount: stat.girls,
            coordinatorOrInCharge: (stat.sub.convenorName || `${stat.sub.name} Co-Ordinator`).slice(0, 120),
            contactPhone: (stat.sub.convenorPhone || '').slice(0, 24),
            facilities: 'Drinking Water, Mats, Fans, Attached Girls Washroom, Lady Escort Desk',
            remarks: 'Auto-planned from live participant count',
            status: 'planned' as RoomAllocationStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: user.uid,
          });
          created++;
        }
      }

      // District-level Operational Rooms
      const specialRooms: Array<{
        key: string;
        building: string;
        roomNo: string;
        floor: string;
        category: RoomAllocationCategory;
        capacity: number;
        allocated: number;
        facilities: string;
        inCharge: string;
      }> = [
        {
          key: 'ALL__coordinators',
          building: 'Administrative / DPSC Block',
          roomNo: 'Hall C-1',
          floor: 'Ground Floor',
          category: 'coordinators',
          capacity: 30,
          allocated: Math.max(10, subDivisions.length * 2),
          facilities: 'Tables, Charging Points, Document Verification Desk, Tea Service',
          inCharge: 'District Sports Convenor',
        },
        {
          key: 'ALL__officials',
          building: 'Administrative / DPSC Block',
          roomNo: 'Control Room 1',
          floor: 'Ground Floor',
          category: 'officials',
          capacity: 40,
          allocated: Math.max(15, districtWideSummary.activeOfficials),
          facilities: 'PA System, Printer, Result Entry Terminals, Drinking Water',
          inCharge: 'Secretary / DPSC Control Officer',
        },
        {
          key: 'ALL__judges',
          building: 'Ground Pavilion / Tent Zone',
          roomNo: 'Judges Pavilion',
          floor: 'Ground Floor',
          category: 'judges',
          capacity: 35,
          allocated: Math.max(12, districtWideSummary.activeJudges),
          facilities: 'Stopwatches, Measuring Tapes, Result Sheets, Seating',
          inCharge: 'Chief Technical Official',
        },
        {
          key: 'ALL__vip_dignitaries',
          building: 'VIP Guest House',
          roomNo: 'VIP Lounge',
          floor: 'Ground Floor',
          category: 'vip_dignitaries',
          capacity: 25,
          allocated: 15,
          facilities: 'Sofa Seating, Refreshments, Protocol Escort, Attached Washroom',
          inCharge: 'Chairman / Protocol Officer',
        },
        {
          key: 'ALL__medical_control',
          building: 'Ground Pavilion / Tent Zone',
          roomNo: 'Medical Tent',
          floor: 'Open Ground Pavilion',
          category: 'medical_control',
          capacity: 12,
          allocated: 6,
          facilities: 'First-Aid Kit, Stretcher, ORS & Ice Packs, Standby Ambulance',
          inCharge: 'Medical / First-Aid Officer',
        },
      ];

      for (const sp of specialRooms) {
        if (!existingKeys.has(sp.key)) {
          const id = sanitizeDocId(`room_auto_${sp.category}_${Date.now().toString(36)}`);
          batch.set(doc(db, 'roomAllocations', id), {
            buildingOrBlock: sp.building,
            roomNumber: sp.roomNo,
            floor: sp.floor,
            category: sp.category,
            subDivisionId: 'ALL',
            subDivisionName: 'All Sub-Divisions (District)',
            circleNames: [],
            genderRestriction: 'Officials' as RoomGenderRestriction,
            capacity: sp.capacity,
            allocatedCount: sp.allocated,
            coordinatorOrInCharge: sp.inCharge,
            contactPhone: '',
            facilities: sp.facilities,
            remarks: 'Auto-planned district sports operational room',
            status: 'planned' as RoomAllocationStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: user.uid,
          });
          created++;
        }
      }

      if (created === 0) {
        showToast('Standard Sub-Division & District rooms are already planned. Edit any room or add custom Circle rooms below.', 'info');
        setBusy(false);
        return;
      }

      await batch.commit();
      const actor = resolveActivityActor({ user, isAdmin, isSiOfficial });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'config_updated',
          title: `Auto-Planned ${created} Pre-Sports Rooms`,
          details: 'Generated Sub-Division Boys/Girls rest rooms and District operational rooms from live roster counts.',
        });
      }
      showToast(`Created ${created} starter room allocations based on live counts.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'roomAllocations');
    } finally {
      setBusy(false);
    }
  };

  const filteredRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return [...roomAllocations]
      .filter((r) => {
        if (roomSubFilter !== 'ALL_FILTER' && r.subDivisionId !== roomSubFilter) return false;
        if (roomCategoryFilter !== 'ALL' && r.category !== roomCategoryFilter) return false;
        if (roomStatusFilter !== 'ALL' && r.status !== roomStatusFilter) return false;
        if (q) {
          const hay = [
            r.roomNumber,
            r.buildingOrBlock,
            r.floor || '',
            r.subDivisionName,
            ...(r.circleNames || []),
            r.coordinatorOrInCharge || '',
            r.facilities || '',
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort(
        (a, b) =>
          a.buildingOrBlock.localeCompare(b.buildingOrBlock) ||
          a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
      );
  }, [roomAllocations, roomSubFilter, roomCategoryFilter, roomStatusFilter, roomSearch]);

  // ======================== FOOD COUPON ALLOCATION STATE ========================
  const [foodEditingId, setFoodEditingId] = useState<string | null>(null);
  const [foodSubDivId, setFoodSubDivId] = useState<string>(subDivisions[0]?.id || 'ALL');
  const [foodCircleName, setFoodCircleName] = useState<string>('All Circles');
  const [foodRecipientGroup, setFoodRecipientGroup] = useState<FoodCouponRecipientGroup>('participants');
  const [foodRecipientLabel, setFoodRecipientLabel] = useState<string>('');
  const [foodAllocationCode, setFoodAllocationCode] = useState<string>('');
  const [foodSerialPrefix, setFoodSerialPrefix] = useState<string>('');
  const [foodMealDay, setFoodMealDay] = useState<string>(MEAL_DAY_OPTIONS[0]);
  const [foodBreakfast, setFoodBreakfast] = useState<number>(0);
  const [foodLunch, setFoodLunch] = useState<number>(0);
  const [foodTiffin, setFoodTiffin] = useState<number>(0);
  const [foodTea, setFoodTea] = useState<number>(0);
  const [foodInCharge, setFoodInCharge] = useState<string>(subDivisions[0]?.convenorName || '');
  const [foodPhone, setFoodPhone] = useState<string>(subDivisions[0]?.convenorPhone || '');
  const [foodCounter, setFoodCounter] = useState<string>(COUNTER_PRESETS[0]);
  const [foodStatus, setFoodStatus] = useState<FoodCouponDistributionStatus>('planned');
  const [foodHandedOverTo, setFoodHandedOverTo] = useState<string>('');
  const [foodRemarks, setFoodRemarks] = useState<string>('');

  const [foodSubFilter, setFoodSubFilter] = useState<string>('ALL_FILTER');
  const [foodGroupFilter, setFoodGroupFilter] = useState<'ALL' | FoodCouponRecipientGroup>('ALL');
  const [foodStatusFilter, setFoodStatusFilter] = useState<'ALL' | FoodCouponDistributionStatus>('ALL');
  const [foodSearch, setFoodSearch] = useState('');
  const [ticketMealFilter, setTicketMealFilter] = useState<'ALL' | 'BREAKFAST' | 'LUNCH' | 'TIFFIN' | 'TEA'>('ALL');
  const [printingTickets, setPrintingTickets] = useState(false);
  const [handoverPromptId, setHandoverPromptId] = useState<string | null>(null);
  const [handoverReceiverDraft, setHandoverReceiverDraft] = useState('');
  const [confirmDeleteFoodId, setConfirmDeleteFoodId] = useState<string | null>(null);

  const selectedFoodSubDivObj = useMemo(
    () => subDivisions.find((s) => s.id === foodSubDivId) || null,
    [subDivisions, foodSubDivId]
  );

  const availableCirclesForFoodSubDiv = useMemo(() => {
    if (foodSubDivId === 'ALL') return [];
    const subName = selectedFoodSubDivObj?.name || foodSubDivId;
    const presetCircles = getCirclesForSubDivision(subName);
    const liveCircles = Array.from(
      new Set(
        students
          .filter((s) => s.panchayatId === foodSubDivId && s.circleName)
          .map((s) => (s.circleName || '').trim().toUpperCase())
      )
    );
    return Array.from(new Set([...presetCircles, ...liveCircles])).sort();
  }, [foodSubDivId, selectedFoodSubDivObj, students]);

  const liveSuggestedHeadcountForFoodForm = useMemo(() => {
    if (foodRecipientGroup === 'participants') {
      if (foodSubDivId === 'ALL') return students.length;
      return students.filter((s) => {
        if (s.panchayatId !== foodSubDivId) return false;
        if (foodCircleName && foodCircleName !== 'All Circles') {
          return (s.circleName || '').trim().toUpperCase() === foodCircleName.toUpperCase();
        }
        return true;
      }).length;
    }
    if (foodRecipientGroup === 'officials') return Math.max(10, districtWideSummary.activeOfficials);
    if (foodRecipientGroup === 'judges') return Math.max(10, districtWideSummary.activeJudges);
    if (foodRecipientGroup === 'coordinators') {
      return foodSubDivId === 'ALL' ? Math.max(10, subDivisions.length * 2) : 2;
    }
    return 10;
  }, [
    foodRecipientGroup,
    foodSubDivId,
    foodCircleName,
    students,
    districtWideSummary.activeOfficials,
    districtWideSummary.activeJudges,
    subDivisions.length,
  ]);

  const handleFoodSubDivChange = (newSubId: string) => {
    setFoodSubDivId(newSubId);
    setFoodCircleName('All Circles');
    const found = subDivisions.find((s) => s.id === newSubId);
    if (found && !foodEditingId) {
      setFoodInCharge(found.convenorName || '');
      setFoodPhone(found.convenorPhone || '');
    }
  };

  const applyHeadcountToMeals = (headcount: number) => {
    const clean = clampInt(headcount, 0, 5000);
    setFoodBreakfast(clean);
    setFoodLunch(clean);
    setFoodTiffin(clean);
    setFoodTea(clean);
  };

  const resetFoodForm = () => {
    setFoodEditingId(null);
    const firstSub = subDivisions[0];
    setFoodSubDivId(firstSub?.id || 'ALL');
    setFoodCircleName('All Circles');
    setFoodRecipientGroup('participants');
    setFoodRecipientLabel('');
    setFoodAllocationCode('');
    setFoodSerialPrefix('');
    setFoodMealDay(MEAL_DAY_OPTIONS[0]);
    setFoodBreakfast(0);
    setFoodLunch(0);
    setFoodTiffin(0);
    setFoodTea(0);
    setFoodInCharge(firstSub?.convenorName || '');
    setFoodPhone(firstSub?.convenorPhone || '');
    setFoodCounter(COUNTER_PRESETS[0]);
    setFoodStatus('planned');
    setFoodHandedOverTo('');
    setFoodRemarks('');
  };

  const handleEditFood = (item: FoodCouponAllocationRecord) => {
    setFoodEditingId(item.id);
    setFoodSubDivId(item.subDivisionId);
    setFoodCircleName(item.circleName || 'All Circles');
    setFoodRecipientGroup(item.recipientGroup);
    setFoodRecipientLabel(item.recipientLabel);
    setFoodAllocationCode(item.allocationCode);
    setFoodSerialPrefix(item.serialPrefix || '');
    setFoodMealDay(item.mealDay);
    setFoodBreakfast(item.breakfastCount);
    setFoodLunch(item.lunchCount);
    setFoodTiffin(item.tiffinSnacksCount);
    setFoodTea(item.teaWaterCount);
    setFoodInCharge(item.inChargeName || '');
    setFoodPhone(item.inChargePhone || '');
    setFoodCounter(item.counterLocation || COUNTER_PRESETS[0]);
    setFoodStatus(item.distributionStatus);
    setFoodHandedOverTo(item.handedOverTo || '');
    setFoodRemarks(item.remarks || '');
    setView('food');
  };

  const handleSaveFood = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const subObj = subDivisions.find((s) => s.id === foodSubDivId);
    const subName = foodSubDivId === 'ALL' ? 'All Sub-Divisions (District)' : (subObj?.name || foodSubDivId);
    const subCode = foodSubDivId === 'ALL' ? 'DIST' : (subObj?.code || 'SUB');

    const bCount = clampInt(foodBreakfast, 0, 5000);
    const lCount = clampInt(foodLunch, 0, 5000);
    const tfCount = clampInt(foodTiffin, 0, 5000);
    const twCount = clampInt(foodTea, 0, 5000);
    const total = bCount + lCount + tfCount + twCount;

    const circleClean = (foodCircleName || 'All Circles').trim().slice(0, 100);
    const autoLabel =
      foodRecipientLabel.trim() ||
      `${subName}${circleClean && circleClean !== 'All Circles' ? ` — ${circleClean}` : ''} (${FOOD_RECIPIENT_LABELS[foodRecipientGroup]})`;

    const autoCode =
      foodAllocationCode.trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 40) ||
      `FC-${subCode}-${String(foodCouponAllocations.length + 1).padStart(3, '0')}`;

    const autoPrefix =
      foodSerialPrefix.trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 32) ||
      `N24P-${subCode}`;

    if (autoLabel.length < 2 || autoCode.length < 3) {
      showToast('Enter a valid Recipient Label and Allocation Code.', 'error');
      return;
    }

    const payloadBase = {
      allocationCode: autoCode,
      subDivisionId: foodSubDivId.slice(0, 48),
      subDivisionName: subName.slice(0, 100),
      circleName: circleClean,
      recipientGroup: foodRecipientGroup,
      recipientLabel: autoLabel.slice(0, 160),
      inChargeName: foodInCharge.trim().slice(0, 120),
      inChargePhone: foodPhone.trim().slice(0, 24),
      mealDay: (foodMealDay.trim() || MEAL_DAY_OPTIONS[0]).slice(0, 60),
      breakfastCount: bCount,
      lunchCount: lCount,
      tiffinSnacksCount: tfCount,
      teaWaterCount: twCount,
      totalCoupons: Math.min(20000, total),
      serialPrefix: autoPrefix,
      counterLocation: foodCounter.trim().slice(0, 120),
      distributionStatus: foodStatus,
      handedOverTo: foodHandedOverTo.trim().slice(0, 120),
      remarks: foodRemarks.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    };

    setBusy(true);
    try {
      const actor = resolveActivityActor({ user, isAdmin, isSiOfficial });
      if (foodEditingId) {
        await updateDoc(doc(db, 'foodCouponAllocations', foodEditingId), payloadBase);
        if (actor) {
          void recordActivityLog({
            actor,
            actionType: 'config_updated',
            title: `Updated Food Coupon Packet: ${autoCode}`,
            details: `${autoLabel} · Total ${payloadBase.totalCoupons} coupons (B:${bCount}, L:${lCount}, Tf:${tfCount}, Tea:${twCount})`,
          });
        }
        showToast(`Food coupon packet ${autoCode} updated.`, 'success');
      } else {
        const docId = sanitizeDocId(`food_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
        await setDoc(doc(db, 'foodCouponAllocations', docId), {
          ...payloadBase,
          createdAt: serverTimestamp(),
        });
        if (actor) {
          void recordActivityLog({
            actor,
            actionType: 'config_updated',
            title: `Allocated Food Coupon Packet: ${autoCode}`,
            details: `${autoLabel} · Total ${payloadBase.totalCoupons} coupons`,
          });
        }
        showToast(`Food coupon packet ${autoCode} saved (${payloadBase.totalCoupons} coupons).`, 'success');
      }
      resetFoodForm();
    } catch (err) {
      handleFirestoreError(err, foodEditingId ? OperationType.UPDATE : OperationType.CREATE, 'foodCouponAllocations');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoGenerateFoodPackets = async (mode: 'subdivision' | 'circle') => {
    if (!user) return;
    setBusy(true);
    try {
      const batch = writeBatch(db);
      let created = 0;
      const existingSig = new Set(
        foodCouponAllocations.map(
          (f) => `${f.subDivisionId}__${(f.circleName || '').toUpperCase()}__${f.recipientGroup}`
        )
      );

      let seq = foodCouponAllocations.length + 1;

      if (mode === 'subdivision') {
        for (const stat of subDivStats) {
          // 1. Sub-Division Participants packet
          const pKey = `${stat.sub.id}__ALL CIRCLES__participants`;
          if (!existingSig.has(pKey)) {
            const count = stat.totalStudents;
            const id = sanitizeDocId(`food_sub_${stat.sub.code.toLowerCase()}_p_${Date.now().toString(36)}`);
            const code = `FC-${stat.sub.code}-${String(seq++).padStart(3, '0')}`;
            batch.set(doc(db, 'foodCouponAllocations', id), {
              allocationCode: code,
              subDivisionId: stat.sub.id,
              subDivisionName: stat.sub.name,
              circleName: 'All Circles',
              recipientGroup: 'participants' as FoodCouponRecipientGroup,
              recipientLabel: `${stat.sub.name} Sub-Division Participants`,
              inChargeName: (stat.sub.convenorName || `${stat.sub.name} Co-Ordinator`).slice(0, 120),
              inChargePhone: (stat.sub.convenorPhone || '').slice(0, 24),
              mealDay: MEAL_DAY_OPTIONS[0],
              breakfastCount: count,
              lunchCount: count,
              tiffinSnacksCount: count,
              teaWaterCount: count,
              totalCoupons: count * 4,
              serialPrefix: `N24P-${stat.sub.code}-P`,
              counterLocation: COUNTER_PRESETS[0],
              distributionStatus: 'planned' as FoodCouponDistributionStatus,
              handedOverTo: '',
              remarks: 'Auto-calculated from live registered participants',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            });
            created++;
          }

          // 2. Sub-Division Co-Ordinators & Escorts packet
          const cKey = `${stat.sub.id}__ALL CIRCLES__coordinators`;
          if (!existingSig.has(cKey)) {
            const escortCount = Math.max(4, stat.activeCirclesCount * 2);
            const id = sanitizeDocId(`food_sub_${stat.sub.code.toLowerCase()}_c_${Date.now().toString(36)}`);
            const code = `FC-${stat.sub.code}-${String(seq++).padStart(3, '0')}`;
            batch.set(doc(db, 'foodCouponAllocations', id), {
              allocationCode: code,
              subDivisionId: stat.sub.id,
              subDivisionName: stat.sub.name,
              circleName: 'All Circles',
              recipientGroup: 'coordinators' as FoodCouponRecipientGroup,
              recipientLabel: `${stat.sub.name} Co-Ordinators & Escorts`,
              inChargeName: (stat.sub.convenorName || `${stat.sub.name} Co-Ordinator`).slice(0, 120),
              inChargePhone: (stat.sub.convenorPhone || '').slice(0, 24),
              mealDay: MEAL_DAY_OPTIONS[0],
              breakfastCount: escortCount,
              lunchCount: escortCount,
              tiffinSnacksCount: escortCount,
              teaWaterCount: escortCount * 2,
              totalCoupons: escortCount * 5,
              serialPrefix: `N24P-${stat.sub.code}-C`,
              counterLocation: COUNTER_PRESETS[2],
              distributionStatus: 'planned' as FoodCouponDistributionStatus,
              handedOverTo: '',
              remarks: 'Sub-Division Co-Ordinator & Circle Escort Teachers',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            });
            created++;
          }
        }

        // District Officials & Judges Packets
        const districtGroups: Array<{
          group: FoodCouponRecipientGroup;
          label: string;
          count: number;
          prefix: string;
          counter: string;
        }> = [
          {
            group: 'officials',
            label: 'District Officials, S.I, A.I, Chairman & DPSC Staff',
            count: Math.max(20, districtWideSummary.activeOfficials),
            prefix: 'N24P-OFF',
            counter: COUNTER_PRESETS[3],
          },
          {
            group: 'judges',
            label: 'Technical Judges & Track/Field Referees',
            count: Math.max(15, districtWideSummary.activeJudges),
            prefix: 'N24P-JDG',
            counter: COUNTER_PRESETS[3],
          },
          {
            group: 'vip_dignitaries',
            label: 'Hon’ble Dignitaries & Special Guests',
            count: 20,
            prefix: 'N24P-VIP',
            counter: COUNTER_PRESETS[4],
          },
        ];

        for (const dg of districtGroups) {
          const dKey = `ALL__DISTRICT DESK__${dg.group}`;
          if (!existingSig.has(dKey)) {
            const id = sanitizeDocId(`food_dist_${dg.group}_${Date.now().toString(36)}`);
            const code = `FC-DIST-${String(seq++).padStart(3, '0')}`;
            batch.set(doc(db, 'foodCouponAllocations', id), {
              allocationCode: code,
              subDivisionId: 'ALL',
              subDivisionName: 'All Sub-Divisions (District)',
              circleName: 'District Desk',
              recipientGroup: dg.group,
              recipientLabel: dg.label,
              inChargeName: 'Hospitality / Food Committee',
              inChargePhone: '',
              mealDay: MEAL_DAY_OPTIONS[0],
              breakfastCount: dg.count,
              lunchCount: dg.count,
              tiffinSnacksCount: dg.count,
              teaWaterCount: dg.count * 2,
              totalCoupons: dg.count * 5,
              serialPrefix: dg.prefix,
              counterLocation: dg.counter,
              distributionStatus: 'planned' as FoodCouponDistributionStatus,
              handedOverTo: '',
              remarks: 'Auto-generated district hospitality packet',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            });
            created++;
          }
        }
      } else {
        // Circle-wise Participant Packets from live registered students
        for (const stat of subDivStats) {
          for (const [circleName, counts] of stat.circleCountMap.entries()) {
            const cKey = `${stat.sub.id}__${circleName.toUpperCase()}__participants`;
            if (existingSig.has(cKey)) continue;
            if (created >= 40) break; // keep single batch compact and fast
            const cleanCircleSlug = circleName.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 10);
            const id = sanitizeDocId(
              `food_cir_${stat.sub.code.toLowerCase()}_${cleanCircleSlug}_${Date.now().toString(36)}_${seq}`
            );
            const code = `FC-${stat.sub.code}-${String(seq++).padStart(3, '0')}`;
            batch.set(doc(db, 'foodCouponAllocations', id), {
              allocationCode: code,
              subDivisionId: stat.sub.id,
              subDivisionName: stat.sub.name,
              circleName: circleName.slice(0, 100),
              recipientGroup: 'participants' as FoodCouponRecipientGroup,
              recipientLabel: `${circleName} Circle Participants (${stat.sub.name})`.slice(0, 160),
              inChargeName: (stat.sub.convenorName || `${stat.sub.name} Co-Ordinator`).slice(0, 120),
              inChargePhone: (stat.sub.convenorPhone || '').slice(0, 24),
              mealDay: MEAL_DAY_OPTIONS[0],
              breakfastCount: counts.total,
              lunchCount: counts.total,
              tiffinSnacksCount: counts.total,
              teaWaterCount: counts.total,
              totalCoupons: counts.total * 4,
              serialPrefix: `N24P-${stat.sub.code}-${cleanCircleSlug.toUpperCase().slice(0, 5)}`,
              counterLocation: COUNTER_PRESETS[0],
              distributionStatus: 'planned' as FoodCouponDistributionStatus,
              handedOverTo: '',
              remarks: `Circle-wise auto-packet (${counts.boys} Boys, ${counts.girls} Girls)`,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: user.uid,
            });
            created++;
          }
        }
      }

      if (created === 0) {
        showToast(
          mode === 'circle'
            ? 'No new Circles with registered participants found (or Circle packets already exist).'
            : 'Sub-Division & District food packets are already created.',
          'info'
        );
        setBusy(false);
        return;
      }

      await batch.commit();
      const actor = resolveActivityActor({ user, isAdmin, isSiOfficial });
      if (actor) {
        void recordActivityLog({
          actor,
          actionType: 'config_updated',
          title: `Auto-Generated ${created} Food Coupon Packet(s)`,
          details: mode === 'circle' ? 'Circle-wise participant food coupon allocations.' : 'Sub-Division & District food coupon allocations.',
        });
      }
      showToast(`Generated ${created} food coupon allocation packet(s).`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'foodCouponAllocations');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateFoodStatus = async (
    item: FoodCouponAllocationRecord,
    nextStatus: FoodCouponDistributionStatus,
    receiverName?: string
  ) => {
    if (!user) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'foodCouponAllocations', item.id), {
        distributionStatus: nextStatus,
        handedOverTo: (receiverName !== undefined ? receiverName : item.handedOverTo || '').trim().slice(0, 120),
        updatedAt: serverTimestamp(),
        updatedBy: user.uid,
      });
      setHandoverPromptId(null);
      setHandoverReceiverDraft('');
      showToast(`${item.allocationCode} marked as ${FOOD_STATUS_LABELS[nextStatus]}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `foodCouponAllocations/${item.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFood = async (item: FoodCouponAllocationRecord) => {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'foodCouponAllocations', item.id));
      setConfirmDeleteFoodId(null);
      if (foodEditingId === item.id) resetFoodForm();
      showToast(`Deleted food coupon packet ${item.allocationCode}.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `foodCouponAllocations/${item.id}`);
    } finally {
      setBusy(false);
    }
  };

  const filteredFood = useMemo(() => {
    const q = foodSearch.trim().toLowerCase();
    return [...foodCouponAllocations]
      .filter((f) => {
        if (foodSubFilter !== 'ALL_FILTER' && f.subDivisionId !== foodSubFilter) return false;
        if (foodGroupFilter !== 'ALL' && f.recipientGroup !== foodGroupFilter) return false;
        if (foodStatusFilter !== 'ALL' && f.distributionStatus !== foodStatusFilter) return false;
        if (q) {
          const hay = [
            f.allocationCode,
            f.subDivisionName,
            f.circleName || '',
            f.recipientLabel,
            f.inChargeName || '',
            f.counterLocation || '',
            f.handedOverTo || '',
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort(
        (a, b) =>
          a.subDivisionName.localeCompare(b.subDivisionName) ||
          (a.circleName || '').localeCompare(b.circleName || '') ||
          a.allocationCode.localeCompare(b.allocationCode)
      );
  }, [foodCouponAllocations, foodSubFilter, foodGroupFilter, foodStatusFilter, foodSearch]);

  const handlePrintFoodTickets = async (targetList: FoodCouponAllocationRecord[]) => {
    if (targetList.length === 0) {
      showToast('No food coupon allocations available to print.', 'error');
      return;
    }
    setPrintingTickets(true);
    try {
      const { generatedCount, truncated } = await generateFoodCouponTicketsPdf(targetList, portalConfig, {
        mealFilter: ticketMealFilter,
        maxTicketsCap: 400,
      });
      if (generatedCount === 0) {
        showToast('Selected packets have 0 coupons for the chosen meal filter.', 'info');
      } else if (truncated) {
        showToast(`Printed first ${generatedCount} QR coupons (filter by Sub-Division or Meal to print remaining packets cleanly).`, 'info');
      } else {
        showToast(`Downloaded ${generatedCount} QR food coupons (${Math.ceil(generatedCount / 8)} A4 pages).`, 'success');
      }
    } catch {
      showToast('Could not generate food coupon tickets PDF.', 'error');
    } finally {
      setPrintingTickets(false);
    }
  };

  const handleExportRoomsCsv = () => {
    downloadCsv(
      `N24P-Sports-2026-Room-Allocations-${filteredRooms.length}.csv`,
      [
        'Room No',
        'Building / Block',
        'Floor',
        'Sub-Division',
        'Circles',
        'Category',
        'Gender',
        'Allocated',
        'Capacity',
        'In-Charge / Co-Ordinator',
        'Phone',
        'Facilities',
        'Status',
        'Remarks',
      ],
      filteredRooms.map((r) => [
        r.roomNumber,
        r.buildingOrBlock,
        r.floor || '',
        r.subDivisionName,
        (r.circleNames || []).join(' | ') || 'All Circles',
        ROOM_CATEGORY_LABELS[r.category] || r.category,
        r.genderRestriction,
        r.allocatedCount,
        r.capacity,
        r.coordinatorOrInCharge || '',
        r.contactPhone || '',
        r.facilities || '',
        ROOM_STATUS_LABELS[r.status],
        r.remarks || '',
      ])
    );
    showToast(`Exported ${filteredRooms.length} room allocations to CSV.`, 'success');
  };

  const handleExportFoodCsv = () => {
    downloadCsv(
      `N24P-Sports-2026-Food-Coupon-Allocations-${filteredFood.length}.csv`,
      [
        'Code',
        'Sub-Division',
        'Circle',
        'Recipient Group',
        'Recipient Label',
        'Meal Day',
        'Breakfast',
        'Lunch',
        'Tiffin / Snacks',
        'Tea / Water',
        'Total Coupons',
        'Serial Prefix',
        'In-Charge',
        'Phone',
        'Counter',
        'Status',
        'Handed Over To',
        'Remarks',
      ],
      filteredFood.map((f) => [
        f.allocationCode,
        f.subDivisionName,
        f.circleName || 'All Circles',
        FOOD_RECIPIENT_LABELS[f.recipientGroup] || f.recipientGroup,
        f.recipientLabel,
        f.mealDay,
        f.breakfastCount,
        f.lunchCount,
        f.tiffinSnacksCount,
        f.teaWaterCount,
        f.totalCoupons,
        f.serialPrefix || '',
        f.inChargeName || '',
        f.inChargePhone || '',
        f.counterLocation || '',
        FOOD_STATUS_LABELS[f.distributionStatus],
        f.handedOverTo || '',
        f.remarks || '',
      ])
    );
    showToast(`Exported ${filteredFood.length} food coupon packets to CSV.`, 'success');
  };

  return (
    <div className="space-y-6">
      {/* Header & Workspace Segmented Switcher */}
      <div className="bg-white border border-line rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-saffron">
            Pre-Sports Day Logistics Desk · {portalConfig.venue}
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-ochre-deep">
            Room &amp; Food Coupon Arrangements
          </h2>
          <p className="text-xs text-ink-muted max-w-2xl">
            Plan Sub-Division &amp; Circle-wise rest rooms, Co-Ordinator / Official rooms, and meal coupon packets directly from your live participant headcount, then print door placards, handover registers, and QR food coupons.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface border border-line rounded-lg self-start lg:self-center shrink-0">
          {(
            [
              { id: 'overview', label: 'Headcount Matrix', icon: ClipboardList },
              { id: 'rooms', label: `Rooms (${roomAllocations.length})`, icon: Building2 },
              { id: 'food', label: `Food Coupons (${foodCouponAllocations.length})`, icon: Utensils },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-ochre-deep text-white'
                    : 'text-ink-muted hover:text-ink hover:bg-white'
                }`}
              >
                <Icon className="size-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Live Roster Headcount</p>
          <p className="font-mono text-2xl font-bold text-ochre-deep mt-1 tabular-nums">
            {students.length}
          </p>
          <p className="text-xs text-ink-muted mt-1">
            Participants · {districtWideSummary.activeOfficials} Officials · {districtWideSummary.activeJudges} Judges
          </p>
        </div>
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Rooms Allocated</p>
          <p className="font-mono text-2xl font-bold text-saffron mt-1 tabular-nums">
            {districtWideSummary.totalRooms}
          </p>
          <p className="text-xs text-ink-muted mt-1 tabular-nums">
            Capacity {districtWideSummary.totalRoomCapacity} · {districtWideSummary.readyRooms} Ready/Occupied
          </p>
        </div>
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Total Food Coupons</p>
          <p className="font-mono text-2xl font-bold text-ochre-deep mt-1 tabular-nums">
            {districtWideSummary.totalFoodCoupons.toLocaleString('en-IN')}
          </p>
          <p className="text-xs text-ink-muted mt-1 tabular-nums">
            Lunch: {districtWideSummary.totalLunch} · B.Fast: {districtWideSummary.totalBreakfast} · Tiffin: {districtWideSummary.totalTiffin}
          </p>
        </div>
        <div className="bg-white border border-line rounded-xl p-4">
          <p className="text-xs text-ink-muted">Coupon Handover Progress</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {districtWideSummary.handedOverPackets} / {foodCouponAllocations.length}
          </p>
          <p className="text-xs text-ink-muted mt-1">
            Packets handed over to Co-Ordinators
          </p>
        </div>
      </div>

      {/* ==================== VIEW 1: LIVE HEADCOUNT & READINESS MATRIX ==================== */}
      {view === 'overview' && (
        <div className="space-y-6">
          {/* Quick Setup Bar */}
          <div className="bg-surface border border-line rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-ochre-deep">
                One-Click Pre-Sports Starter Setup
              </p>
              <p className="text-xs text-ink-muted">
                Auto-plan Sub-Division Boys/Girls rooms, District Official/Judge rooms, and Food Coupon packets directly from live participant counts — you can refine Circle assignments anytime.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAutoPlanRooms()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-saffron transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Wand2 className="size-3.5" />
                Auto-Plan Rooms
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAutoGenerateFoodPackets('subdivision')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-saffron text-white text-xs font-semibold hover:bg-ochre-deep transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Utensils className="size-3.5" />
                Auto-Plan Food (Sub-Div)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAutoGenerateFoodPackets('circle')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-line text-ochre-deep text-xs font-semibold hover:bg-saffron-soft transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Utensils className="size-3.5" />
                Auto-Plan Food (Circle-Wise)
              </button>
            </div>
          </div>

          {/* Sub-Division Readiness Comparison Table */}
          <div className="bg-white border border-line rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-lg text-ochre-deep">
                  Sub-Division &amp; Circle Readiness Matrix
                </h3>
                <p className="text-xs text-ink-muted">
                  Live comparison of registered participants vs. room capacity and lunch coupon coverage across all 5 Sub-Divisions.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => generateRoomAllocationMasterPdf(roomAllocations, portalConfig)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep hover:bg-saffron-soft whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="size-3.5" />
                  Room Chart PDF
                </button>
                <button
                  type="button"
                  onClick={() => generateFoodCouponRegisterPdf(foodCouponAllocations, portalConfig)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ochre-deep hover:bg-saffron-soft whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="size-3.5" />
                  Food Register PDF
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-surface border-b border-line text-ochre-deep">
                    <th className="py-3 px-4">Sub-Division &amp; Co-Ordinator</th>
                    <th className="py-3 px-3 text-right">Participants (B / G)</th>
                    <th className="py-3 px-3">Active Circles</th>
                    <th className="py-3 px-3 text-right">Rooms &amp; Capacity</th>
                    <th className="py-3 px-3">Room Coverage</th>
                    <th className="py-3 px-3 text-right">Lunch / Total Coupons</th>
                    <th className="py-3 px-3">Food Coverage</th>
                    <th className="py-3 px-4 text-right">Quick Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {subDivStats.map((row) => {
                    const roomShortfall = row.totalStudents - row.roomCapacity;
                    const foodShortfall = row.totalStudents - row.lunchAllocated;
                    const circleEntries = Array.from(row.circleCountMap.entries()).sort((a, b) =>
                      a[0].localeCompare(b[0])
                    );

                    return (
                      <tr key={row.sub.id} className="hover:bg-surface/60 transition-colors">
                        <td className="py-3 px-4 align-top">
                          <p className="font-bold text-ink">{row.sub.name}</p>
                          <p className="text-ink-muted mt-0.5">
                            {row.sub.convenorName || 'Co-Ordinator not set'}
                            {row.sub.convenorPhone ? ` · ${row.sub.convenorPhone}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right align-top font-mono tabular-nums">
                          <span className="font-bold text-ink text-sm">{row.totalStudents}</span>
                          <span className="block text-ink-muted">
                            {row.boys}B / {row.girls}G
                          </span>
                        </td>
                        <td className="py-3 px-3 align-top max-w-[230px]">
                          {circleEntries.length === 0 ? (
                            <span className="text-ink-muted">No entries yet</span>
                          ) : (
                            <p className="text-ink leading-relaxed">
                              {circleEntries.map(([c, cnt], i) => (
                                <span key={c}>
                                  {i > 0 && <span className="text-ink-muted"> · </span>}
                                  <span className="font-medium">{c}</span>{' '}
                                  <span className="font-mono text-ink-muted tabular-nums">({cnt.total})</span>
                                </span>
                              ))}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right align-top font-mono tabular-nums">
                          <span className="font-bold text-ochre-deep">{row.roomCount} rm</span>
                          <span className="block text-ink-muted">Cap {row.roomCapacity}</span>
                        </td>
                        <td className="py-3 px-3 align-top">
                          {row.roomCount === 0 ? (
                            <span className="text-amber-800 font-semibold">Not Planned</span>
                          ) : roomShortfall > 0 ? (
                            <span className="text-red-700 font-semibold tabular-nums">
                              Need +{roomShortfall} seats
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="size-3.5" />
                              Covered
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right align-top font-mono tabular-nums">
                          <span className="font-bold text-ochre-deep">{row.lunchAllocated} Lunch</span>
                          <span className="block text-ink-muted">{row.totalCoupons} total</span>
                        </td>
                        <td className="py-3 px-3 align-top">
                          {row.foodPacketCount === 0 ? (
                            <span className="text-amber-800 font-semibold">Not Planned</span>
                          ) : foodShortfall > 0 ? (
                            <span className="text-red-700 font-semibold tabular-nums">
                              Need +{foodShortfall} lunch
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                              <CheckCircle2 className="size-3.5" />
                              Covered
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right align-top">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                handleRoomSubDivChange(row.sub.id);
                                setRoomSubFilter(row.sub.id);
                                setView('rooms');
                              }}
                              className="text-ochre-deep font-semibold hover:text-saffron hover:underline cursor-pointer"
                            >
                              Rooms
                            </button>
                            <span className="text-line">|</span>
                            <button
                              type="button"
                              onClick={() => {
                                handleFoodSubDivChange(row.sub.id);
                                setFoodSubFilter(row.sub.id);
                                setView('food');
                              }}
                              className="text-ochre-deep font-semibold hover:text-saffron hover:underline cursor-pointer"
                            >
                              Food
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 2: ROOM ALLOCATION WORKSPACE ==================== */}
      {view === 'rooms' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Form: Add / Edit Room */}
          <form
            onSubmit={(e) => void handleSaveRoom(e)}
            className="xl:col-span-5 bg-white border border-line rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="font-display font-bold text-lg text-ochre-deep">
                  {roomEditingId ? 'Edit Room Allocation' : 'Allocate New Room / Hall'}
                </h3>
                <p className="text-xs text-ink-muted">
                  Assign rooms by Sub-Division, specific Circles, Boys/Girls rest wings, Co-Ordinators, or Officials.
                </p>
              </div>
              {roomEditingId && (
                <button
                  type="button"
                  onClick={resetRoomForm}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="size-3.5" />
                  Cancel
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Building / Wing / Pavilion *
                </label>
                <input
                  type="text"
                  list="room-building-presets"
                  required
                  maxLength={100}
                  value={roomBuilding}
                  onChange={(e) => setRoomBuilding(e.target.value)}
                  placeholder="e.g., Main School Building or Girls Rest Wing"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
                <datalist id="room-building-presets">
                  {BUILDING_PRESETS.map((b) => (
                    <option key={b} value={b} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Room / Hall No. *</label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  placeholder="e.g., Room 101 / Hall A"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Floor / Zone</label>
                <input
                  type="text"
                  list="room-floor-presets"
                  maxLength={40}
                  value={roomFloor}
                  onChange={(e) => setRoomFloor(e.target.value)}
                  placeholder="Ground Floor"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
                <datalist id="room-floor-presets">
                  {FLOOR_PRESETS.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Room Category *</label>
                <select
                  value={roomCategory}
                  onChange={(e) => handleRoomCategoryChange(e.target.value as RoomAllocationCategory)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  {(Object.keys(ROOM_CATEGORY_LABELS) as RoomAllocationCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {ROOM_CATEGORY_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Gender / Occupancy *</label>
                <select
                  value={roomGender}
                  onChange={(e) => setRoomGender(e.target.value as RoomGenderRestriction)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="Boys">Boys</option>
                  <option value="Girls">Girls</option>
                  <option value="Mixed">Mixed (Participants + Escorts)</option>
                  <option value="Officials">Officials / Co-Ordinators / VIP</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Assigned Sub-Division *
                </label>
                <select
                  value={roomSubDivId}
                  onChange={(e) => handleRoomSubDivChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  {subDivisions.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} ({sub.code})
                    </option>
                  ))}
                  <option value="ALL">All Sub-Divisions (District / Officials / VIP / Judges)</option>
                </select>
              </div>

              {/* Circle-Wise Multi-Selector */}
              {roomSubDivId !== 'ALL' && availableCirclesForRoomSubDiv.length > 0 && (
                <div className="sm:col-span-2 bg-surface border border-line rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ochre-deep">
                      Circle-Wise Assignment ({roomSelectedCircles.length === 0 ? 'All Circles' : `${roomSelectedCircles.length} Selected`})
                    </span>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setRoomSelectedCircles(availableCirclesForRoomSubDiv.slice(0, 25))}
                        className="text-saffron font-semibold hover:underline cursor-pointer"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setRoomSelectedCircles([])}
                        className="text-ink-muted hover:text-ink cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                    {availableCirclesForRoomSubDiv.map((circle) => {
                      const active = roomSelectedCircles.includes(circle);
                      const circleStuCount = students.filter(
                        (s) =>
                          s.panchayatId === roomSubDivId &&
                          (s.circleName || '').trim().toUpperCase() === circle &&
                          (roomGender === 'Boys'
                            ? s.gender === 'Boys'
                            : roomGender === 'Girls'
                              ? s.gender === 'Girls'
                              : true)
                      ).length;
                      return (
                        <button
                          key={circle}
                          type="button"
                          onClick={() => toggleRoomCircle(circle)}
                          className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-ochre-deep text-white'
                              : 'bg-white border border-line text-ink hover:border-saffron/60'
                          }`}
                        >
                          {circle}
                          {circleStuCount > 0 ? ` (${circleStuCount})` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Room Capacity</label>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={roomCapacity}
                  onChange={(e) => setRoomCapacity(clampInt(e.target.value, 0, 1000))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-ink-muted">Allocated Count</label>
                  {roomSubDivId !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => {
                        setRoomAllocatedCount(liveMatchingStudentsForRoomForm);
                        if (roomCapacity < liveMatchingStudentsForRoomForm) {
                          setRoomCapacity(Math.ceil(liveMatchingStudentsForRoomForm * 1.2));
                        }
                      }}
                      className="text-[11px] font-semibold text-saffron hover:underline cursor-pointer tabular-nums"
                    >
                      Use Live ({liveMatchingStudentsForRoomForm})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={roomAllocatedCount}
                  onChange={(e) => setRoomAllocatedCount(clampInt(e.target.value, 0, 1000))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Co-Ordinator / Room In-Charge
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={roomInCharge}
                  onChange={(e) => setRoomInCharge(e.target.value)}
                  placeholder="Name of Co-Ordinator / Caretaker"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Contact Phone</label>
                <input
                  type="tel"
                  maxLength={24}
                  value={roomPhone}
                  onChange={(e) => setRoomPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Room Facilities / Setup Checklist
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={roomFacilities}
                  onChange={(e) => setRoomFacilities(e.target.value)}
                  placeholder="Drinking Water, Fans, Floor Mats, Washroom, First-Aid"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Readiness Status</label>
                <select
                  value={roomStatus}
                  onChange={(e) => setRoomStatus(e.target.value as RoomAllocationStatus)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="planned">Planned</option>
                  <option value="ready">Ready (Prepared &amp; Labelled)</option>
                  <option value="occupied">Occupied (Team Checked In)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Remarks</label>
                <input
                  type="text"
                  maxLength={300}
                  value={roomRemarks}
                  onChange={(e) => setRoomRemarks(e.target.value)}
                  placeholder="Optional instructions"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-saffron transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saving...' : roomEditingId ? 'Save Room Changes' : 'Add Room Allocation'}
            </button>
          </form>

          {/* Right Panel: Room Directory, Filters & Print Tools */}
          <div className="xl:col-span-7 space-y-4">
            {/* Toolbar & Exports */}
            <div className="bg-white border border-line rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-ochre-deep">
                  Allocated Rooms ({filteredRooms.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAutoPlanRooms()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-saffron-soft border border-saffron/40 text-ochre-deep text-xs font-semibold hover:bg-ochre-light whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wand2 className="size-3.5" />
                    Auto-Plan Starter Rooms
                  </button>
                  <button
                    type="button"
                    disabled={filteredRooms.length === 0}
                    onClick={() => generateRoomAllocationMasterPdf(filteredRooms, portalConfig)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ink hover:bg-saffron-soft whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <FileText className="size-3.5" />
                    Chart PDF
                  </button>
                  <button
                    type="button"
                    disabled={filteredRooms.length === 0}
                    onClick={() => generateRoomDoorPlacardsPdf(filteredRooms, portalConfig)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-saffron whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <DoorOpen className="size-3.5" />
                    Door Placards PDF
                  </button>
                  <button
                    type="button"
                    disabled={filteredRooms.length === 0}
                    onClick={handleExportRoomsCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ink-muted hover:text-ink whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="size-3.5" />
                    CSV
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="relative">
                  <Search className="size-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={roomSearch}
                    onChange={(e) => setRoomSearch(e.target.value)}
                    placeholder="Search room, circle..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-saffron"
                  />
                </div>
                <select
                  value={roomSubFilter}
                  onChange={(e) => setRoomSubFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="ALL_FILTER">All Sub-Divisions</option>
                  {subDivisions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value="ALL">District / Officials / VIP</option>
                </select>
                <select
                  value={roomCategoryFilter}
                  onChange={(e) => setRoomCategoryFilter(e.target.value as 'ALL' | RoomAllocationCategory)}
                  className="px-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="ALL">All Categories</option>
                  {(Object.keys(ROOM_CATEGORY_LABELS) as RoomAllocationCategory[]).map((k) => (
                    <option key={k} value={k}>
                      {ROOM_CATEGORY_LABELS[k]}
                    </option>
                  ))}
                </select>
                <select
                  value={roomStatusFilter}
                  onChange={(e) => setRoomStatusFilter(e.target.value as 'ALL' | RoomAllocationStatus)}
                  className="px-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="planned">Planned</option>
                  <option value="ready">Ready</option>
                  <option value="occupied">Occupied</option>
                </select>
              </div>
            </div>

            {/* Room Table */}
            <div className="bg-white border border-line rounded-xl overflow-hidden">
              {filteredRooms.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-ink">No room allocations match your filters.</p>
                  <p className="text-xs text-ink-muted">
                    Use the form on the left or click <strong>Auto-Plan Starter Rooms</strong> to create Sub-Division Boys/Girls rest rooms and District official rooms automatically.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-surface border-b border-line text-ochre-deep">
                        <th className="py-2.5 px-3">Room &amp; Wing</th>
                        <th className="py-2.5 px-3">Sub-Division &amp; Circles</th>
                        <th className="py-2.5 px-3 text-right">Alloc / Cap</th>
                        <th className="py-2.5 px-3">In-Charge</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filteredRooms.map((room) => {
                        const overCapacity = room.capacity > 0 && room.allocatedCount > room.capacity;
                        return (
                          <tr key={room.id} className="hover:bg-surface/60 transition-colors">
                            <td className="py-3 px-3 align-top">
                              <p className="font-bold text-ink">{room.roomNumber}</p>
                              <p className="text-ink-muted">
                                {room.buildingOrBlock}
                                {room.floor ? ` · ${room.floor}` : ''}
                              </p>
                              <p className="text-[11px] text-saffron font-medium mt-0.5">
                                {ROOM_CATEGORY_LABELS[room.category]} · {room.genderRestriction}
                              </p>
                            </td>
                            <td className="py-3 px-3 align-top max-w-[200px]">
                              <p className="font-semibold text-ochre-deep">{room.subDivisionName}</p>
                              <p className="text-ink-muted mt-0.5 leading-snug">
                                {room.circleNames && room.circleNames.length > 0
                                  ? room.circleNames.join(' · ')
                                  : 'All Circles / Full Unit'}
                              </p>
                            </td>
                            <td className="py-3 px-3 text-right align-top font-mono tabular-nums">
                              <span className={`font-bold ${overCapacity ? 'text-red-700' : 'text-ink'}`}>
                                {room.allocatedCount} / {room.capacity}
                              </span>
                              {overCapacity && (
                                <span className="block text-[11px] font-sans text-red-700 font-semibold">
                                  Over capacity
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 align-top">
                              <p className="text-ink font-medium">{room.coordinatorOrInCharge || '—'}</p>
                              {room.contactPhone && (
                                <p className="font-mono text-[11px] text-ink-muted">{room.contactPhone}</p>
                              )}
                            </td>
                            <td className="py-3 px-3 align-top">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleCycleRoomStatus(room)}
                                title="Click to cycle Planned → Ready → Occupied"
                                className={`text-xs font-semibold hover:underline cursor-pointer ${
                                  room.status === 'occupied'
                                    ? 'text-emerald-700'
                                    : room.status === 'ready'
                                      ? 'text-ochre-deep'
                                      : 'text-ink-muted'
                                }`}
                              >
                                {ROOM_STATUS_LABELS[room.status]}
                              </button>
                            </td>
                            <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                              {confirmDeleteRoomId === room.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteRoom(room)}
                                    className="px-2 py-1 rounded bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRoomId(null)}
                                    className="px-2 py-1 rounded border border-line text-[11px] text-ink-muted cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => generateRoomDoorPlacardsPdf([room], portalConfig)}
                                    title="Print Door Placard PDF"
                                    className="p-1.5 rounded-md text-ink-muted hover:text-ochre-deep hover:bg-surface cursor-pointer"
                                  >
                                    <Printer className="size-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleEditRoom(room)}
                                    title="Edit Room"
                                    className="p-1.5 rounded-md text-ink-muted hover:text-ochre-deep hover:bg-surface cursor-pointer"
                                  >
                                    <Edit3 className="size-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteRoomId(room.id)}
                                    title="Delete Room"
                                    className="p-1.5 rounded-md text-ink-muted hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="size-3.5" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 3: FOOD COUPON ALLOCATION WORKSPACE ==================== */}
      {view === 'food' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Form: Add / Edit Food Coupon Allocation */}
          <form
            onSubmit={(e) => void handleSaveFood(e)}
            className="xl:col-span-5 bg-white border border-line rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div>
                <h3 className="font-display font-bold text-lg text-ochre-deep">
                  {foodEditingId ? 'Edit Food Coupon Packet' : 'Allocate Food Coupon Packet'}
                </h3>
                <p className="text-xs text-ink-muted">
                  Allocate Breakfast, Lunch, Tiffin/Snacks &amp; Tea coupons by Sub-Division, Circle, Participants, Co-Ordinators, or Officials.
                </p>
              </div>
              {foodEditingId && (
                <button
                  type="button"
                  onClick={resetFoodForm}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="size-3.5" />
                  Cancel
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Sub-Division *</label>
                <select
                  value={foodSubDivId}
                  onChange={(e) => handleFoodSubDivChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  {subDivisions.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} ({sub.code})
                    </option>
                  ))}
                  <option value="ALL">All Sub-Divisions (District)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Circle / Unit</label>
                {foodSubDivId === 'ALL' ? (
                  <input
                    type="text"
                    maxLength={100}
                    value={foodCircleName}
                    onChange={(e) => setFoodCircleName(e.target.value)}
                    placeholder="District Desk / Hospitality"
                    className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                  />
                ) : (
                  <select
                    value={foodCircleName}
                    onChange={(e) => setFoodCircleName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                  >
                    <option value="All Circles">All Circles (Entire Sub-Division)</option>
                    {availableCirclesForFoodSubDiv.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Recipient Group *</label>
                <select
                  value={foodRecipientGroup}
                  onChange={(e) => setFoodRecipientGroup(e.target.value as FoodCouponRecipientGroup)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  {(Object.keys(FOOD_RECIPIENT_LABELS) as FoodCouponRecipientGroup[]).map((k) => (
                    <option key={k} value={k}>
                      {FOOD_RECIPIENT_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Meal Day *</label>
                <input
                  type="text"
                  list="food-meal-days"
                  required
                  maxLength={60}
                  value={foodMealDay}
                  onChange={(e) => setFoodMealDay(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
                <datalist id="food-meal-days">
                  {MEAL_DAY_OPTIONS.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">
                  Packet / Recipient Label
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={foodRecipientLabel}
                  onChange={(e) => setFoodRecipientLabel(e.target.value)}
                  placeholder="Leave blank to auto-label from Sub-Division, Circle & Group"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              {/* Meal Quantities Block */}
              <div className="sm:col-span-2 bg-surface border border-line rounded-lg p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ochre-deep">
                    Meal Coupon Quantities
                  </span>
                  <button
                    type="button"
                    onClick={() => applyHeadcountToMeals(liveSuggestedHeadcountForFoodForm)}
                    className="text-xs font-semibold text-saffron hover:underline cursor-pointer tabular-nums"
                  >
                    Fill Live Headcount ({liveSuggestedHeadcountForFoodForm}) to All 4 Meals
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">Breakfast</label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={foodBreakfast}
                      onChange={(e) => setFoodBreakfast(clampInt(e.target.value, 0, 5000))}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">Lunch</label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={foodLunch}
                      onChange={(e) => setFoodLunch(clampInt(e.target.value, 0, 5000))}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">Tiffin / Snacks</label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={foodTiffin}
                      onChange={(e) => setFoodTiffin(clampInt(e.target.value, 0, 5000))}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">Tea &amp; Water</label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={foodTea}
                      onChange={(e) => setFoodTea(clampInt(e.target.value, 0, 5000))}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-line">
                  <span className="text-ink-muted">Total Coupons in Packet</span>
                  <span className="font-mono font-bold text-ochre-deep text-sm tabular-nums">
                    {(foodBreakfast + foodLunch + foodTiffin + foodTea).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Allocation Code</label>
                <input
                  type="text"
                  maxLength={40}
                  value={foodAllocationCode}
                  onChange={(e) => setFoodAllocationCode(e.target.value)}
                  placeholder="Auto (e.g. FC-BRST-001)"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Ticket Serial Prefix</label>
                <input
                  type="text"
                  maxLength={32}
                  value={foodSerialPrefix}
                  onChange={(e) => setFoodSerialPrefix(e.target.value)}
                  placeholder="Auto (e.g. N24P-BRST)"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Co-Ordinator / In-Charge</label>
                <input
                  type="text"
                  maxLength={120}
                  value={foodInCharge}
                  onChange={(e) => setFoodInCharge(e.target.value)}
                  placeholder="Person responsible for packet"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Contact Phone</label>
                <input
                  type="tel"
                  maxLength={24}
                  value={foodPhone}
                  onChange={(e) => setFoodPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">Food Counter Location</label>
                <input
                  type="text"
                  list="food-counter-presets"
                  maxLength={120}
                  value={foodCounter}
                  onChange={(e) => setFoodCounter(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
                <datalist id="food-counter-presets">
                  {COUNTER_PRESETS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Distribution Status</label>
                <select
                  value={foodStatus}
                  onChange={(e) => setFoodStatus(e.target.value as FoodCouponDistributionStatus)}
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="planned">Planned</option>
                  <option value="printed">Printed &amp; Bundled</option>
                  <option value="handed_over">Handed Over</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Handed Over To</label>
                <input
                  type="text"
                  maxLength={120}
                  value={foodHandedOverTo}
                  onChange={(e) => setFoodHandedOverTo(e.target.value)}
                  placeholder="Receiver name (when handed over)"
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-ink-muted mb-1">Remarks</label>
                <input
                  type="text"
                  maxLength={300}
                  value={foodRemarks}
                  onChange={(e) => setFoodRemarks(e.target.value)}
                  placeholder="Veg / Non-veg note, special timing, etc."
                  className="w-full px-3 py-2 text-sm bg-white border border-line rounded-lg focus:outline-none focus:border-saffron"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-lg bg-ochre-deep text-white text-sm font-semibold hover:bg-saffron transition-colors cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Saving...' : foodEditingId ? 'Save Coupon Packet Changes' : 'Save Food Coupon Packet'}
            </button>
          </form>

          {/* Right Panel: Food Coupon Directory, Filters, Register & QR Ticket Printing */}
          <div className="xl:col-span-7 space-y-4">
            {/* Toolbar & Exports */}
            <div className="bg-white border border-line rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display font-bold text-base text-ochre-deep">
                  Food Coupon Packets ({filteredFood.length})
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAutoGenerateFoodPackets('subdivision')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-saffron-soft border border-saffron/40 text-ochre-deep text-xs font-semibold hover:bg-ochre-light whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wand2 className="size-3.5" />
                    Auto Sub-Div
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAutoGenerateFoodPackets('circle')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line text-ochre-deep text-xs font-semibold hover:bg-saffron-soft whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wand2 className="size-3.5" />
                    Auto Circle-Wise
                  </button>
                  <button
                    type="button"
                    disabled={filteredFood.length === 0}
                    onClick={() => generateFoodCouponRegisterPdf(filteredFood, portalConfig)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface text-xs font-semibold text-ink hover:bg-saffron-soft whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <FileText className="size-3.5" />
                    Register PDF
                  </button>
                  <button
                    type="button"
                    disabled={filteredFood.length === 0}
                    onClick={handleExportFoodCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-semibold text-ink-muted hover:text-ink whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="size-3.5" />
                    CSV
                  </button>
                </div>
              </div>

              {/* QR Ticket Print Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-surface border border-line">
                <div className="flex items-center gap-2 text-xs">
                  <QrCode className="size-4 text-saffron shrink-0" />
                  <span className="font-semibold text-ochre-deep">Print QR Coupons (8/A4):</span>
                  <select
                    value={ticketMealFilter}
                    onChange={(e) =>
                      setTicketMealFilter(
                        e.target.value as 'ALL' | 'BREAKFAST' | 'LUNCH' | 'TIFFIN' | 'TEA'
                      )
                    }
                    className="px-2 py-1 text-xs bg-white border border-line rounded-md focus:outline-none focus:border-saffron"
                  >
                    <option value="ALL">All 4 Meal Types</option>
                    <option value="BREAKFAST">Breakfast Only</option>
                    <option value="LUNCH">Lunch Only</option>
                    <option value="TIFFIN">Tiffin &amp; Snacks Only</option>
                    <option value="TEA">Tea &amp; Water Only</option>
                  </select>
                </div>
                <button
                  type="button"
                  disabled={printingTickets || filteredFood.length === 0}
                  onClick={() => void handlePrintFoodTickets(filteredFood)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ochre-deep text-white text-xs font-semibold hover:bg-saffron whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Printer className="size-3.5" />
                  {printingTickets ? 'Generating QR PDF...' : 'Download Filtered QR Coupons'}
                </button>
              </div>

              {/* Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="relative">
                  <Search className="size-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={foodSearch}
                    onChange={(e) => setFoodSearch(e.target.value)}
                    placeholder="Search code, circle..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-saffron"
                  />
                </div>
                <select
                  value={foodSubFilter}
                  onChange={(e) => setFoodSubFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="ALL_FILTER">All Sub-Divisions</option>
                  {subDivisions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value="ALL">District / Officials / VIP</option>
                </select>
                <select
                  value={foodGroupFilter}
                  onChange={(e) => setFoodGroupFilter(e.target.value as 'ALL' | FoodCouponRecipientGroup)}
                  className="px-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="ALL">All Recipient Groups</option>
                  {(Object.keys(FOOD_RECIPIENT_LABELS) as FoodCouponRecipientGroup[]).map((k) => (
                    <option key={k} value={k}>
                      {FOOD_RECIPIENT_LABELS[k]}
                    </option>
                  ))}
                </select>
                <select
                  value={foodStatusFilter}
                  onChange={(e) => setFoodStatusFilter(e.target.value as 'ALL' | FoodCouponDistributionStatus)}
                  className="px-2.5 py-1.5 text-xs bg-surface border border-line rounded-lg focus:outline-none focus:border-saffron"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="planned">Planned</option>
                  <option value="printed">Printed</option>
                  <option value="handed_over">Handed Over</option>
                </select>
              </div>
            </div>

            {/* Food Allocations Table */}
            <div className="bg-white border border-line rounded-xl overflow-hidden">
              {filteredFood.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-ink">No food coupon packets match your filters.</p>
                  <p className="text-xs text-ink-muted">
                    Use <strong>Auto Sub-Div</strong> or <strong>Auto Circle-Wise</strong> above to generate food coupon allocations straight from your registered participants, Co-Ordinators, Officials, and Judges.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-surface border-b border-line text-ochre-deep">
                        <th className="py-2.5 px-3">Packet &amp; Sub-Division / Circle</th>
                        <th className="py-2.5 px-2 text-right">B.Fast</th>
                        <th className="py-2.5 px-2 text-right">Lunch</th>
                        <th className="py-2.5 px-2 text-right">Tiffin</th>
                        <th className="py-2.5 px-2 text-right">Tea</th>
                        <th className="py-2.5 px-2 text-right">Total</th>
                        <th className="py-2.5 px-3">Status &amp; Handover</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filteredFood.map((item) => (
                        <tr key={item.id} className="hover:bg-surface/60 transition-colors">
                          <td className="py-3 px-3 align-top">
                            <p className="font-mono font-bold text-saffron">{item.allocationCode}</p>
                            <p className="font-semibold text-ink mt-0.5">{item.recipientLabel}</p>
                            <p className="text-[11px] text-ink-muted">
                              {item.subDivisionName}
                              {item.circleName ? ` · ${item.circleName}` : ''} · {item.mealDay}
                            </p>
                            {item.inChargeName && (
                              <p className="text-[11px] text-ink-muted">
                                In-Charge: {item.inChargeName}
                                {item.inChargePhone ? ` (${item.inChargePhone})` : ''}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-2 text-right align-top font-mono tabular-nums">
                            {item.breakfastCount}
                          </td>
                          <td className="py-3 px-2 text-right align-top font-mono font-bold text-ochre-deep tabular-nums">
                            {item.lunchCount}
                          </td>
                          <td className="py-3 px-2 text-right align-top font-mono tabular-nums">
                            {item.tiffinSnacksCount}
                          </td>
                          <td className="py-3 px-2 text-right align-top font-mono tabular-nums">
                            {item.teaWaterCount}
                          </td>
                          <td className="py-3 px-2 text-right align-top font-mono font-bold text-ink tabular-nums">
                            {item.totalCoupons}
                          </td>
                          <td className="py-3 px-3 align-top">
                            {handoverPromptId === item.id ? (
                              <div className="space-y-1.5 min-w-[140px]">
                                <input
                                  type="text"
                                  maxLength={120}
                                  value={handoverReceiverDraft}
                                  onChange={(e) => setHandoverReceiverDraft(e.target.value)}
                                  placeholder="Receiver name..."
                                  className="w-full px-2 py-1 text-xs bg-white border border-saffron rounded"
                                />
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      void handleUpdateFoodStatus(item, 'handed_over', handoverReceiverDraft)
                                    }
                                    className="px-2 py-0.5 rounded bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setHandoverPromptId(null)}
                                    className="px-2 py-0.5 rounded border border-line text-[11px] text-ink-muted cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <p
                                  className={`font-semibold ${
                                    item.distributionStatus === 'handed_over'
                                      ? 'text-emerald-700'
                                      : item.distributionStatus === 'printed'
                                        ? 'text-ochre-deep'
                                        : 'text-ink-muted'
                                  }`}
                                >
                                  {FOOD_STATUS_LABELS[item.distributionStatus]}
                                </p>
                                {item.handedOverTo && (
                                  <p className="text-[11px] text-ink-muted">To: {item.handedOverTo}</p>
                                )}
                                <div className="flex flex-wrap gap-2 pt-0.5 text-[11px]">
                                  {item.distributionStatus === 'planned' && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleUpdateFoodStatus(item, 'printed')}
                                      className="text-saffron font-semibold hover:underline cursor-pointer"
                                    >
                                      Mark Printed
                                    </button>
                                  )}
                                  {item.distributionStatus !== 'handed_over' && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setHandoverPromptId(item.id);
                                        setHandoverReceiverDraft(item.inChargeName || '');
                                      }}
                                      className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                                    >
                                      Hand Over
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                            {confirmDeleteFoodId === item.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDeleteFood(item)}
                                  className="px-2 py-1 rounded bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteFoodId(null)}
                                  className="px-2 py-1 rounded border border-line text-[11px] text-ink-muted cursor-pointer"
                                >
                                  No
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={printingTickets}
                                  onClick={() => void handlePrintFoodTickets([item])}
                                  title="Print QR Coupons for this Packet"
                                  className="p-1.5 rounded-md text-ink-muted hover:text-ochre-deep hover:bg-surface cursor-pointer"
                                >
                                  <QrCode className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEditFood(item)}
                                  title="Edit Packet"
                                  className="p-1.5 rounded-md text-ink-muted hover:text-ochre-deep hover:bg-surface cursor-pointer"
                                >
                                  <Edit3 className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteFoodId(item.id)}
                                  title="Delete Packet"
                                  className="p-1.5 rounded-md text-ink-muted hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

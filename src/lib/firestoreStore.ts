import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { getIsoWeekKey, getTodayKey } from '../data/gamification';
import type {
  ActivityLog,
  ChatMessage,
  DocumentChunk,
  DocumentSummary,
  FlashcardSet,
  LeaderboardEntry,
  QuizAttempt,
  StudyDocument,
  UserProfile,
} from '../types/app';
import { OperationType, db, handleFirestoreError } from './firebase';

function tsToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 96);
  return cleaned || `id-${Date.now()}`;
}

export async function getOrCreateUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const userPath = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      const d = snap.data();
      return {
        uid,
        email: typeof d.email === 'string' ? d.email : email,
        displayName: typeof d.displayName === 'string' ? d.displayName : displayName || 'Learner',
        totalXp: Number(d.totalXp || 0),
        weeklyXp: d.weekKey === getIsoWeekKey() ? Number(d.weeklyXp || 0) : 0,
        weekKey: String(d.weekKey || getIsoWeekKey()),
        level: Number(d.level || 1),
        streakDays: Number(d.streakDays || 0),
        longestStreak: Number(d.longestStreak || 0),
        lastActiveDate: String(d.lastActiveDate || ''),
        totalQuizzes: Number(d.totalQuizzes || 0),
        totalQuestions: Number(d.totalQuestions || 0),
        correctAnswers: Number(d.correctAnswers || 0),
        studyMinutes: Number(d.studyMinutes || 0),
        dailyGoalMinutes: Number(d.dailyGoalMinutes || 60),
        dailyGoalXp: Number(d.dailyGoalXp || 100),
        leaderboardVisible: d.leaderboardVisible !== false,
        theme: d.theme === 'dark' || d.theme === 'light' || d.theme === 'system' ? d.theme : 'system',
        preferredLanguage:
          d.preferredLanguage === 'Tamil' || d.preferredLanguage === 'Simple English'
            ? d.preferredLanguage
            : 'English',
        notificationsEnabled: d.notificationsEnabled !== false,
        selectedSubjects: Array.isArray(d.selectedSubjects) ? d.selectedSubjects.slice(0, 30) : [],
        badges: Array.isArray(d.badges) ? d.badges.slice(0, 30) : [],
        createdAt: tsToIso(d.createdAt),
        updatedAt: tsToIso(d.updatedAt),
      };
    }

    const cleanName = (displayName || email.split('@')[0] || 'Learner').trim().slice(0, 80);
    const weekKey = getIsoWeekKey();
    const initial: Record<string, unknown> = {
      uid,
      email: email.slice(0, 200),
      displayName: cleanName,
      totalXp: 0,
      weeklyXp: 0,
      weekKey,
      level: 1,
      streakDays: 0,
      longestStreak: 0,
      lastActiveDate: '',
      totalQuizzes: 0,
      totalQuestions: 0,
      correctAnswers: 0,
      studyMinutes: 0,
      dailyGoalMinutes: 60,
      dailyGoalXp: 100,
      leaderboardVisible: true,
      theme: 'system',
      preferredLanguage: 'English',
      notificationsEnabled: true,
      selectedSubjects: ['computer-science', 'mathematics', 'physics'],
      badges: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'users', uid), initial);

    await setDoc(doc(db, 'leaderboard', uid), {
      uid,
      displayName: cleanName,
      level: 1,
      totalXp: 0,
      weeklyXp: 0,
      accuracy: 0,
      streakDays: 0,
      totalQuizzes: 0,
      visible: true,
      updatedAt: serverTimestamp(),
    });

    const nowIso = new Date().toISOString();
    return {
      uid,
      email: email.slice(0, 200),
      displayName: cleanName,
      totalXp: 0,
      weeklyXp: 0,
      weekKey,
      level: 1,
      streakDays: 0,
      longestStreak: 0,
      lastActiveDate: '',
      totalQuizzes: 0,
      totalQuestions: 0,
      correctAnswers: 0,
      studyMinutes: 0,
      dailyGoalMinutes: 60,
      dailyGoalXp: 100,
      leaderboardVisible: true,
      theme: 'system',
      preferredLanguage: 'English',
      notificationsEnabled: true,
      selectedSubjects: ['computer-science', 'mathematics', 'physics'],
      badges: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function updateProfilePreferences(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'theme'
      | 'preferredLanguage'
      | 'notificationsEnabled'
      | 'leaderboardVisible'
      | 'selectedSubjects'
      | 'dailyGoalMinutes'
      | 'dailyGoalXp'
    >
  >,
  currentProfile: UserProfile
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) payload.displayName = updates.displayName.trim().slice(0, 80) || 'Learner';
    if (updates.theme !== undefined) payload.theme = updates.theme;
    if (updates.preferredLanguage !== undefined) payload.preferredLanguage = updates.preferredLanguage;
    if (updates.notificationsEnabled !== undefined) payload.notificationsEnabled = updates.notificationsEnabled;
    if (updates.leaderboardVisible !== undefined) payload.leaderboardVisible = updates.leaderboardVisible;
    if (updates.selectedSubjects !== undefined) payload.selectedSubjects = updates.selectedSubjects.slice(0, 30);
    if (updates.dailyGoalMinutes !== undefined) {
      payload.dailyGoalMinutes = Math.max(10, Math.min(720, Math.round(updates.dailyGoalMinutes)));
    }
    if (updates.dailyGoalXp !== undefined) {
      payload.dailyGoalXp = Math.max(20, Math.min(2000, Math.round(updates.dailyGoalXp)));
    }

    await updateDoc(doc(db, 'users', uid), payload);

    const accuracy =
      currentProfile.totalQuestions > 0
        ? Math.round((currentProfile.correctAnswers / currentProfile.totalQuestions) * 100)
        : 0;
    await setDoc(doc(db, 'leaderboard', uid), {
      uid,
      displayName: (updates.displayName ?? currentProfile.displayName).trim().slice(0, 80) || 'Learner',
      level: currentProfile.level,
      totalXp: currentProfile.totalXp,
      weeklyXp: currentProfile.weeklyXp,
      accuracy,
      streakDays: currentProfile.streakDays,
      totalQuizzes: currentProfile.totalQuizzes,
      visible: updates.leaderboardVisible ?? currentProfile.leaderboardVisible,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateProfileStats(
  uid: string,
  stats: Pick<
    UserProfile,
    | 'totalXp'
    | 'weeklyXp'
    | 'weekKey'
    | 'level'
    | 'streakDays'
    | 'longestStreak'
    | 'lastActiveDate'
    | 'totalQuizzes'
    | 'totalQuestions'
    | 'correctAnswers'
    | 'studyMinutes'
    | 'badges'
  >,
  meta: Pick<UserProfile, 'displayName' | 'leaderboardVisible'>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...stats,
      badges: stats.badges.slice(0, 30),
      updatedAt: serverTimestamp(),
    });

    const accuracy =
      stats.totalQuestions > 0 ? Math.round((stats.correctAnswers / stats.totalQuestions) * 100) : 0;
    await setDoc(doc(db, 'leaderboard', uid), {
      uid,
      displayName: meta.displayName.slice(0, 80) || 'Learner',
      level: stats.level,
      totalXp: stats.totalXp,
      weeklyXp: stats.weeklyXp,
      accuracy,
      streakDays: stats.streakDays,
      totalQuizzes: stats.totalQuizzes,
      visible: meta.leaderboardVisible,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveStudyDocument(uid: string, docObj: StudyDocument): Promise<void> {
  const docId = sanitizeId(docObj.id);
  const path = `users/${uid}/documents/${docId}`;
  try {
    const docRef = doc(db, 'users', uid, 'documents', docId);
    await setDoc(docRef, {
      ownerId: uid,
      docHash: docObj.docHash.slice(0, 128),
      title: docObj.title.slice(0, 200),
      fileName: docObj.fileName.slice(0, 220),
      fileSize: Math.min(docObj.fileSize, 52428800),
      pageCount: Math.max(1, Math.min(5000, docObj.pageCount)),
      chunkCount: Math.min(500, docObj.chunks.length),
      hasOcr: docObj.hasOcr,
      previewText: docObj.previewText.slice(0, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Batch write up to 60 compact chunks (keeps Firestore writes efficient)
    const chunksToSave = docObj.chunks.slice(0, 60);
    if (chunksToSave.length > 0) {
      const batch = writeBatch(db);
      for (const ch of chunksToSave) {
        const cRef = doc(db, 'users', uid, 'documents', docId, 'chunks', sanitizeId(ch.id));
        batch.set(cRef, {
          ownerId: uid,
          page: ch.page,
          index: ch.index,
          text: ch.text.slice(0, 3000),
        });
      }
      await batch.commit();
    }

    // Save any already-generated guest summaries
    for (const s of docObj.summaries.slice(0, 12)) {
      await setDoc(doc(db, 'users', uid, 'documents', docId, 'summaries', sanitizeId(s.id)), {
        ownerId: uid,
        mode: s.mode.slice(0, 64),
        language: s.language,
        content: s.content.slice(0, 40000),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveDocumentSummary(
  uid: string,
  docId: string,
  summary: DocumentSummary
): Promise<void> {
  const sDocId = sanitizeId(docId);
  const sId = sanitizeId(summary.id);
  const path = `users/${uid}/documents/${sDocId}/summaries/${sId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'documents', sDocId, 'summaries', sId), {
      ownerId: uid,
      mode: summary.mode.slice(0, 64),
      language: summary.language,
      content: summary.content.slice(0, 40000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveChatMessage(
  uid: string,
  docId: string,
  message: ChatMessage
): Promise<void> {
  const sDocId = sanitizeId(docId);
  const mId = sanitizeId(message.id);
  const path = `users/${uid}/documents/${sDocId}/messages/${mId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'documents', sDocId, 'messages', mId), {
      ownerId: uid,
      role: message.role,
      content: message.content.slice(0, 20000),
      style: message.style.slice(0, 32),
      sources: message.sources.slice(0, 6),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadUserDocuments(uid: string): Promise<StudyDocument[]> {
  const path = `users/${uid}/documents`;
  try {
    const q = query(collection(db, 'users', uid, 'documents'), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    const docs: StudyDocument[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      docs.push({
        id: d.id,
        docHash: String(data.docHash || ''),
        title: String(data.title || 'Untitled'),
        fileName: String(data.fileName || ''),
        fileSize: Number(data.fileSize || 0),
        pageCount: Number(data.pageCount || 1),
        chunkCount: Number(data.chunkCount || 0),
        hasOcr: Boolean(data.hasOcr),
        previewText: String(data.previewText || ''),
        chunks: [],
        summaries: [],
        messages: [],
        syncedToCloud: true,
        createdAt: tsToIso(data.createdAt),
      });
    }
    return docs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadDocumentDetails(
  uid: string,
  docId: string
): Promise<{ chunks: DocumentChunk[]; summaries: DocumentSummary[]; messages: ChatMessage[] }> {
  const sDocId = sanitizeId(docId);
  try {
    const [chunkSnap, sumSnap, msgSnap] = await Promise.all([
      getDocs(
        query(collection(db, 'users', uid, 'documents', sDocId, 'chunks'), where('ownerId', '==', uid), limit(120))
      ),
      getDocs(
        query(collection(db, 'users', uid, 'documents', sDocId, 'summaries'), where('ownerId', '==', uid), limit(24))
      ),
      getDocs(
        query(collection(db, 'users', uid, 'documents', sDocId, 'messages'), where('ownerId', '==', uid), limit(50))
      ),
    ]);

    const chunks = chunkSnap.docs
      .map((d) => ({
        id: d.id,
        page: Number(d.data().page || 1),
        index: Number(d.data().index || 0),
        text: String(d.data().text || ''),
      }))
      .sort((a, b) => a.index - b.index);

    const summaries: DocumentSummary[] = sumSnap.docs
      .map((d) => ({
        id: d.id,
        mode: d.data().mode as DocumentSummary['mode'],
        language: d.data().language as DocumentSummary['language'],
        content: String(d.data().content || ''),
        sourcePages: [],
        createdAt: tsToIso(d.data().createdAt),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const messages: ChatMessage[] = msgSnap.docs
      .map((d) => ({
        id: d.id,
        role: d.data().role as ChatMessage['role'],
        content: String(d.data().content || ''),
        style: (d.data().style || 'Detailed') as ChatMessage['style'],
        sources: Array.isArray(d.data().sources) ? d.data().sources : [],
        createdAt: tsToIso(d.data().createdAt),
      }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    return { chunks, summaries, messages };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/documents/${sDocId}`);
  }
}

export async function deleteUserDocument(uid: string, docId: string): Promise<void> {
  const sDocId = sanitizeId(docId);
  const path = `users/${uid}/documents/${sDocId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'documents', sDocId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveQuizAttempt(uid: string, attempt: QuizAttempt): Promise<void> {
  const aId = sanitizeId(attempt.id);
  const path = `users/${uid}/quizAttempts/${aId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'quizAttempts', aId), {
      ownerId: uid,
      subject: attempt.subject.slice(0, 120),
      topic: attempt.topic.slice(0, 160),
      difficulty: attempt.difficulty,
      totalQuestions: Math.max(1, Math.min(50, attempt.totalQuestions)),
      correctCount: Math.max(0, Math.min(attempt.totalQuestions, attempt.correctCount)),
      accuracy: Math.max(0, Math.min(100, attempt.accuracy)),
      xpEarned: Math.max(0, Math.min(1000, attempt.xpEarned)),
      durationSeconds: Math.max(0, Math.min(14400, attempt.durationSeconds)),
      isDailyChallenge: attempt.isDailyChallenge,
      challengeDate: (attempt.challengeDate || getTodayKey()).slice(0, 16),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadQuizAttempts(uid: string): Promise<QuizAttempt[]> {
  const path = `users/${uid}/quizAttempts`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'quizAttempts'), where('ownerId', '==', uid), limit(100))
    );
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          subject: String(x.subject || ''),
          topic: String(x.topic || ''),
          difficulty: x.difficulty as QuizAttempt['difficulty'],
          totalQuestions: Number(x.totalQuestions || 0),
          correctCount: Number(x.correctCount || 0),
          accuracy: Number(x.accuracy || 0),
          xpEarned: Number(x.xpEarned || 0),
          durationSeconds: Number(x.durationSeconds || 0),
          isDailyChallenge: Boolean(x.isDailyChallenge),
          challengeDate: String(x.challengeDate || ''),
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveFlashcardSet(uid: string, setObj: FlashcardSet): Promise<void> {
  const sId = sanitizeId(setObj.id);
  const path = `users/${uid}/flashcardSets/${sId}`;
  try {
    const bounded = setObj.cards.slice(0, 25);
    const learnedCount = bounded.filter((c) => c.status === 'learned').length;
    await setDoc(doc(db, 'users', uid, 'flashcardSets', sId), {
      ownerId: uid,
      title: setObj.title.slice(0, 180),
      sourceType: setObj.sourceType,
      learnedCount,
      cards: bounded,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateFlashcardSetCards(
  uid: string,
  setId: string,
  cards: FlashcardSet['cards']
): Promise<void> {
  const sId = sanitizeId(setId);
  const path = `users/${uid}/flashcardSets/${sId}`;
  try {
    const bounded = cards.slice(0, 25);
    await updateDoc(doc(db, 'users', uid, 'flashcardSets', sId), {
      cards: bounded,
      learnedCount: bounded.filter((c) => c.status === 'learned').length,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function loadFlashcardSets(uid: string): Promise<FlashcardSet[]> {
  const path = `users/${uid}/flashcardSets`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'flashcardSets'), where('ownerId', '==', uid), limit(40))
    );
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          title: String(x.title || ''),
          sourceType: (x.sourceType === 'document' ? 'document' : 'subject') as FlashcardSet['sourceType'],
          learnedCount: Number(x.learnedCount || 0),
          cards: Array.isArray(x.cards) ? x.cards : [],
          createdAt: tsToIso(x.createdAt),
          updatedAt: tsToIso(x.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteFlashcardSet(uid: string, setId: string): Promise<void> {
  const sId = sanitizeId(setId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'flashcardSets', sId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/flashcardSets/${sId}`);
  }
}

export async function logActivity(uid: string, entry: ActivityLog): Promise<void> {
  const aId = sanitizeId(entry.id);
  const path = `users/${uid}/activities/${aId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activities', aId), {
      ownerId: uid,
      type: entry.type,
      title: entry.title.slice(0, 180),
      detail: entry.detail.slice(0, 300),
      xpEarned: Math.max(0, Math.min(1000, entry.xpEarned)),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadActivities(uid: string): Promise<ActivityLog[]> {
  const path = `users/${uid}/activities`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'activities'), where('ownerId', '==', uid), limit(30))
    );
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          type: x.type as ActivityLog['type'],
          title: String(x.title || ''),
          detail: String(x.detail || ''),
          xpEarned: Number(x.xpEarned || 0),
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const snap = await getDocs(query(collection(db, 'leaderboard'), where('visible', '==', true), limit(50)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          uid: String(x.uid || d.id),
          displayName: String(x.displayName || 'Learner'),
          level: Number(x.level || 1),
          totalXp: Number(x.totalXp || 0),
          weeklyXp: Number(x.weeklyXp || 0),
          accuracy: Number(x.accuracy || 0),
          streakDays: Number(x.streakDays || 0),
          totalQuizzes: Number(x.totalQuizzes || 0),
          visible: Boolean(x.visible),
        };
      })
      .sort((a, b) => b.totalXp - a.totalXp);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function wipeUserCloudData(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'leaderboard', uid)).catch(() => {});
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}

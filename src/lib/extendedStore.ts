import {
  collection,
  deleteDoc,
  doc,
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
import type {
  AnswerEvaluation,
  AudioNoteRecord,
  CustomSubject,
  GroupMessage,
  MindMapRecord,
  PyqAnalysis,
  StudyGroup,
  StudyPlan,
  StudyReminder,
  TutorThread,
} from '../types/app';
import { OperationType, db, handleFirestoreError } from './firebase';
import { sanitizeId } from './firestoreStore';

function tsToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

// ── AI Tutor Threads ──────────────────────────────────────────────────────────
export async function saveTutorThread(uid: string, thread: TutorThread, isNew: boolean): Promise<void> {
  const id = sanitizeId(thread.id);
  const path = `users/${uid}/tutorThreads/${id}`;
  try {
    const messages = thread.messages.slice(-40).map((m) => ({
      id: m.id.slice(0, 64),
      role: m.role,
      content: m.content.slice(0, 8000),
      createdAt: m.createdAt,
    }));
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'tutorThreads', id), {
        ownerId: uid,
        title: thread.title.slice(0, 180) || 'Tutor Chat',
        subject: thread.subject.slice(0, 120),
        level: thread.level,
        language: thread.language,
        messages,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'tutorThreads', id), {
        title: thread.title.slice(0, 180) || 'Tutor Chat',
        level: thread.level,
        language: thread.language,
        messages,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadTutorThreads(uid: string): Promise<TutorThread[]> {
  const path = `users/${uid}/tutorThreads`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'tutorThreads'), where('ownerId', '==', uid), limit(30)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          title: String(x.title || 'Tutor Chat'),
          subject: String(x.subject || 'General'),
          level: (x.level || 'Intermediate') as TutorThread['level'],
          language: (x.language || 'English') as TutorThread['language'],
          messages: Array.isArray(x.messages) ? x.messages : [],
          createdAt: tsToIso(x.createdAt),
          updatedAt: tsToIso(x.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteTutorThread(uid: string, threadId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'tutorThreads', sanitizeId(threadId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/tutorThreads/${threadId}`);
  }
}

// ── AI Study Plans ────────────────────────────────────────────────────────────
export async function saveStudyPlan(uid: string, plan: StudyPlan, isNew: boolean): Promise<void> {
  const id = sanitizeId(plan.id);
  const path = `users/${uid}/studyPlans/${id}`;
  try {
    const base = {
      title: plan.title.slice(0, 180) || 'Study Plan',
      strategy: plan.strategy.slice(0, 2000),
      hoursPerDay: Math.max(0.5, Math.min(16, plan.hoursPerDay)),
      subjects: plan.subjects.slice(0, 15),
      tasks: plan.tasks.slice(0, 80),
      reminderTime: (plan.reminderTime || '').slice(0, 10),
    };
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'studyPlans', id), {
        ownerId: uid,
        ...base,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'studyPlans', id), {
        ...base,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function loadStudyPlans(uid: string): Promise<StudyPlan[]> {
  const path = `users/${uid}/studyPlans`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'studyPlans'), where('ownerId', '==', uid), limit(15)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          title: String(x.title || 'Study Plan'),
          strategy: String(x.strategy || ''),
          hoursPerDay: Number(x.hoursPerDay || 2),
          subjects: Array.isArray(x.subjects) ? x.subjects : [],
          tasks: Array.isArray(x.tasks) ? x.tasks : [],
          reminderTime: typeof x.reminderTime === 'string' ? x.reminderTime : '',
          createdAt: tsToIso(x.createdAt),
          updatedAt: tsToIso(x.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteStudyPlan(uid: string, planId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'studyPlans', sanitizeId(planId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/studyPlans/${planId}`);
  }
}

// ── PYQ Analyses ──────────────────────────────────────────────────────────────
export async function savePyqAnalysis(uid: string, analysis: PyqAnalysis): Promise<void> {
  const id = sanitizeId(analysis.id);
  const path = `users/${uid}/pyqAnalyses/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'pyqAnalyses', id), {
      ownerId: uid,
      subject: analysis.subject.slice(0, 120),
      paperLabels: analysis.paperLabels.slice(0, 10),
      overview: analysis.overview.slice(0, 3000),
      disclaimer: analysis.disclaimer.slice(0, 500),
      extractedQuestions: analysis.extractedQuestions.slice(0, 80),
      topicFrequency: analysis.topicFrequency.slice(0, 30),
      practiceQuestions: analysis.practiceQuestions.slice(0, 20),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadPyqAnalyses(uid: string): Promise<PyqAnalysis[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'pyqAnalyses'), where('ownerId', '==', uid), limit(20)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          subject: String(x.subject || ''),
          paperLabels: Array.isArray(x.paperLabels) ? x.paperLabels : [],
          overview: String(x.overview || ''),
          disclaimer: String(x.disclaimer || ''),
          extractedQuestions: Array.isArray(x.extractedQuestions) ? x.extractedQuestions : [],
          topicFrequency: Array.isArray(x.topicFrequency) ? x.topicFrequency : [],
          practiceQuestions: Array.isArray(x.practiceQuestions) ? x.practiceQuestions : [],
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/pyqAnalyses`);
  }
}

export async function deletePyqAnalysis(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'pyqAnalyses', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/pyqAnalyses/${id}`);
  }
}

// ── Answer Evaluations ────────────────────────────────────────────────────────
export async function saveAnswerEvaluation(uid: string, ev: AnswerEvaluation): Promise<void> {
  const id = sanitizeId(ev.id);
  const path = `users/${uid}/evaluations/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'evaluations', id), {
      ownerId: uid,
      subject: ev.subject.slice(0, 120),
      question: ev.question.slice(0, 2000),
      studentAnswer: ev.studentAnswer.slice(0, 8000),
      maxMarks: ev.maxMarks,
      score: Math.max(0, Math.min(ev.maxMarks, ev.score)),
      verdict: ev.verdict.slice(0, 1500),
      modelAnswer: ev.modelAnswer.slice(0, 10000),
      missingPoints: ev.missingPoints.slice(0, 20),
      factualMistakes: ev.factualMistakes.slice(0, 20),
      improvementTips: ev.improvementTips.slice(0, 20),
      breakdown: ev.breakdown,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadAnswerEvaluations(uid: string): Promise<AnswerEvaluation[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'evaluations'), where('ownerId', '==', uid), limit(30)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          subject: String(x.subject || 'General'),
          question: String(x.question || ''),
          studentAnswer: String(x.studentAnswer || ''),
          maxMarks: (x.maxMarks === 2 || x.maxMarks === 5 || x.maxMarks === 10 || x.maxMarks === 13 ? x.maxMarks : 5) as AnswerEvaluation['maxMarks'],
          score: Number(x.score || 0),
          verdict: String(x.verdict || ''),
          modelAnswer: String(x.modelAnswer || ''),
          missingPoints: Array.isArray(x.missingPoints) ? x.missingPoints : [],
          factualMistakes: Array.isArray(x.factualMistakes) ? x.factualMistakes : [],
          improvementTips: Array.isArray(x.improvementTips) ? x.improvementTips : [],
          breakdown: (x.breakdown || { correctness: 0, relevance: 0, completeness: 0, clarity: 0 }) as AnswerEvaluation['breakdown'],
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/evaluations`);
  }
}

export async function deleteAnswerEvaluation(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'evaluations', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/evaluations/${id}`);
  }
}

// ── Mind Maps ─────────────────────────────────────────────────────────────────
export async function saveMindMap(uid: string, mapRec: MindMapRecord): Promise<void> {
  const id = sanitizeId(mapRec.id);
  try {
    await setDoc(doc(db, 'users', uid, 'mindMaps', id), {
      ownerId: uid,
      topic: mapRec.topic.slice(0, 200),
      sourceType: mapRec.sourceType,
      language: mapRec.language,
      root: mapRec.root,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/mindMaps/${id}`);
  }
}

export async function loadMindMaps(uid: string): Promise<MindMapRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'mindMaps'), where('ownerId', '==', uid), limit(25)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          topic: String(x.topic || ''),
          sourceType: (x.sourceType === 'document' ? 'document' : 'topic') as MindMapRecord['sourceType'],
          language: (x.language || 'English') as MindMapRecord['language'],
          root: x.root as MindMapRecord['root'],
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/mindMaps`);
  }
}

export async function deleteMindMap(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'mindMaps', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/mindMaps/${id}`);
  }
}

// ── Audio Notes ───────────────────────────────────────────────────────────────
export async function saveAudioNote(uid: string, note: AudioNoteRecord): Promise<void> {
  const id = sanitizeId(note.id);
  try {
    await setDoc(doc(db, 'users', uid, 'audioNotes', id), {
      ownerId: uid,
      title: note.title.slice(0, 200),
      transcript: note.transcript.slice(0, 45000),
      summary: note.summary.slice(0, 8000),
      notes: note.notes.slice(0, 30000),
      concepts: note.concepts.slice(0, 24),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/audioNotes/${id}`);
  }
}

export async function loadAudioNotes(uid: string): Promise<AudioNoteRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'audioNotes'), where('ownerId', '==', uid), limit(25)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          title: String(x.title || ''),
          transcript: String(x.transcript || ''),
          summary: String(x.summary || ''),
          notes: String(x.notes || ''),
          concepts: Array.isArray(x.concepts) ? x.concepts : [],
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/audioNotes`);
  }
}

export async function deleteAudioNote(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'audioNotes', sanitizeId(id)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/audioNotes/${id}`);
  }
}

// ── Social Learning: Study Groups & Content Reports ──────────────────────────
export async function loadStudyGroups(): Promise<StudyGroup[]> {
  try {
    const snap = await getDocs(query(collection(db, 'studyGroups'), limit(40)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerId: String(x.ownerId || ''),
          ownerName: String(x.ownerName || 'Learner'),
          name: String(x.name || ''),
          subject: String(x.subject || ''),
          description: String(x.description || ''),
          createdAt: tsToIso(x.createdAt),
          updatedAt: tsToIso(x.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'studyGroups');
  }
}

export async function createStudyGroup(
  uid: string,
  displayName: string,
  input: { name: string; subject: string; description: string }
): Promise<StudyGroup> {
  const id = sanitizeId(`grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'studyGroups', id), {
      ownerId: uid,
      ownerName: displayName.slice(0, 80) || 'Learner',
      name: input.name.trim().slice(0, 120),
      subject: input.subject.trim().slice(0, 100),
      description: input.description.trim().slice(0, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'studyGroups', id, 'members', uid), {
      uid,
      displayName: displayName.slice(0, 80) || 'Learner',
      role: 'owner',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
    const now = new Date().toISOString();
    return {
      id,
      ownerId: uid,
      ownerName: displayName.slice(0, 80) || 'Learner',
      name: input.name.trim().slice(0, 120),
      subject: input.subject.trim().slice(0, 100),
      description: input.description.trim().slice(0, 500),
      createdAt: now,
      updatedAt: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `studyGroups/${id}`);
  }
}

export async function joinStudyGroup(groupId: string, uid: string, displayName: string): Promise<void> {
  const gid = sanitizeId(groupId);
  try {
    await setDoc(doc(db, 'studyGroups', gid, 'members', uid), {
      uid,
      displayName: displayName.slice(0, 80) || 'Learner',
      role: 'member',
      joinedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `studyGroups/${gid}/members/${uid}`);
  }
}

export async function leaveStudyGroup(groupId: string, uid: string): Promise<void> {
  const gid = sanitizeId(groupId);
  try {
    await deleteDoc(doc(db, 'studyGroups', gid, 'members', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `studyGroups/${gid}/members/${uid}`);
  }
}

export async function loadGroupMembers(groupId: string): Promise<Array<{ uid: string; displayName: string; role: string }>> {
  const gid = sanitizeId(groupId);
  try {
    const snap = await getDocs(query(collection(db, 'studyGroups', gid, 'members'), limit(100)));
    return snap.docs.map((d) => ({
      uid: String(d.data().uid || d.id),
      displayName: String(d.data().displayName || 'Learner'),
      role: String(d.data().role || 'member'),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `studyGroups/${gid}/members`);
  }
}

export async function loadGroupMessages(groupId: string): Promise<GroupMessage[]> {
  const gid = sanitizeId(groupId);
  try {
    const snap = await getDocs(query(collection(db, 'studyGroups', gid, 'messages'), limit(60)));
    return snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          authorId: String(x.authorId || ''),
          authorName: String(x.authorName || 'Learner'),
          kind: (x.kind || 'discussion') as GroupMessage['kind'],
          title: typeof x.title === 'string' ? x.title : '',
          body: String(x.body || ''),
          resourceUrl: typeof x.resourceUrl === 'string' ? x.resourceUrl : '',
          createdAt: tsToIso(x.createdAt),
        };
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `studyGroups/${gid}/messages`);
  }
}

export async function postGroupMessage(
  groupId: string,
  uid: string,
  displayName: string,
  payload: { kind: GroupMessage['kind']; title?: string; body: string; resourceUrl?: string }
): Promise<GroupMessage> {
  const gid = sanitizeId(groupId);
  const mid = sanitizeId(`msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const cleanUrl = payload.resourceUrl?.trim() || '';
  const safeUrl = cleanUrl.startsWith('https://') ? cleanUrl.slice(0, 400) : '';
  try {
    await setDoc(doc(db, 'studyGroups', gid, 'messages', mid), {
      authorId: uid,
      authorName: displayName.slice(0, 80) || 'Learner',
      kind: payload.kind,
      title: (payload.title || '').trim().slice(0, 160),
      body: payload.body.trim().slice(0, 3000),
      resourceUrl: safeUrl,
      createdAt: serverTimestamp(),
    });
    return {
      id: mid,
      authorId: uid,
      authorName: displayName.slice(0, 80) || 'Learner',
      kind: payload.kind,
      title: (payload.title || '').trim().slice(0, 160),
      body: payload.body.trim().slice(0, 3000),
      resourceUrl: safeUrl,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `studyGroups/${gid}/messages/${mid}`);
  }
}

export async function submitContentReport(
  uid: string,
  groupId: string,
  messageId: string,
  reason: string
): Promise<void> {
  const rid = sanitizeId(`rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  try {
    await setDoc(doc(db, 'contentReports', rid), {
      reporterId: uid,
      groupId: sanitizeId(groupId),
      messageId: sanitizeId(messageId),
      reason: reason.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `contentReports/${rid}`);
  }
}

// ── Custom Study Subjects ─────────────────────────────────────────────────────
export async function loadCustomSubjects(uid: string): Promise<CustomSubject[]> {
  const path = `users/${uid}/customSubjects`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'customSubjects'), where('ownerId', '==', uid), limit(60))
    );
    return snap.docs
      .map((d) => {
        const x = d.data();
        const topics = Array.isArray(x.topics)
          ? x.topics.map((t) => String(t).trim()).filter(Boolean).slice(0, 40)
          : [];
        return {
          id: d.id,
          name: String(x.name || 'Untitled Subject'),
          category: String(x.category || 'General Education'),
          description: String(x.description || ''),
          topics,
          notes: typeof x.notes === 'string' ? x.notes : '',
          createdAt: tsToIso(x.createdAt),
          updatedAt: tsToIso(x.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCustomSubject(
  uid: string,
  subject: CustomSubject,
  isNew: boolean
): Promise<void> {
  const id = sanitizeId(subject.id);
  const path = `users/${uid}/customSubjects/${id}`;
  const cleanTopics = subject.topics
    .map((t) => t.trim().slice(0, 100))
    .filter(Boolean)
    .slice(0, 40);
  const payload = {
    name: subject.name.trim().slice(0, 100),
    category: subject.category,
    description: subject.description.trim().slice(0, 400),
    topics: cleanTopics,
    notes: (subject.notes || '').trim().slice(0, 2000),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'customSubjects', id), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'customSubjects', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCustomSubject(uid: string, subjectId: string): Promise<void> {
  const id = sanitizeId(subjectId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'customSubjects', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/customSubjects/${id}`);
  }
}

// ── Study Reminders ──────────────────────────────────────────────────────────
export async function loadReminders(uid: string): Promise<StudyReminder[]> {
  const path = `users/${uid}/reminders`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'reminders'), where('ownerId', '==', uid), limit(100))
    );
    return snap.docs
      .map((d) => {
        const x = d.data();
        const repeat = (
          ['none', 'daily', 'weekly', 'monthly', 'custom'].includes(String(x.repeat))
            ? String(x.repeat)
            : 'none'
        ) as StudyReminder['repeat'];
        return {
          id: d.id,
          title: String(x.title || 'Study Reminder'),
          description: String(x.description || ''),
          category: (x.category || 'Study Session') as StudyReminder['category'],
          scheduledAt: String(x.scheduledAt || new Date().toISOString()),
          dateKey: String(x.dateKey || ''),
          timeKey: String(x.timeKey || '18:00'),
          repeat,
          ...(typeof x.customIntervalDays === 'number'
            ? { customIntervalDays: Math.max(1, Math.min(365, Math.round(x.customIntervalDays))) }
            : {}),
          enabled: Boolean(x.enabled),
          completed: Boolean(x.completed),
          ...(typeof x.lastNotifiedFor === 'string' && x.lastNotifiedFor
            ? { lastNotifiedFor: x.lastNotifiedFor }
            : {}),
          createdAt: tsToIso(x.createdAt),
          updatedAt: tsToIso(x.updatedAt),
        };
      })
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveReminder(
  uid: string,
  reminder: StudyReminder,
  isNew: boolean
): Promise<void> {
  const id = sanitizeId(reminder.id);
  const path = `users/${uid}/reminders/${id}`;
  const payload: Record<string, unknown> = {
    title: reminder.title.trim().slice(0, 120),
    description: (reminder.description || '').trim().slice(0, 600),
    category: reminder.category,
    scheduledAt: reminder.scheduledAt.slice(0, 64),
    dateKey: reminder.dateKey.slice(0, 16),
    timeKey: reminder.timeKey.slice(0, 8),
    repeat: reminder.repeat,
    enabled: Boolean(reminder.enabled),
    completed: Boolean(reminder.completed),
  };
  if (reminder.repeat === 'custom') {
    payload.customIntervalDays = Math.max(
      1,
      Math.min(365, Math.round(reminder.customIntervalDays || 1))
    );
  }
  if (reminder.lastNotifiedFor) {
    payload.lastNotifiedFor = reminder.lastNotifiedFor.slice(0, 64);
  }
  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'reminders', id), {
        ownerId: uid,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid, 'reminders', id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteReminder(uid: string, reminderId: string): Promise<void> {
  const id = sanitizeId(reminderId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'reminders', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/reminders/${id}`);
  }
}


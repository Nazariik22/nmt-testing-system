
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {

    function isSignedIn() {
      return request.auth != null;
    }

    function userProfileExists() {
      return isSignedIn()
        && exists(/databases/$(database)/documents/users/$(request.auth.uid));
    }

    function userProfile() {
      return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
    }

    function isAdmin() {
      return userProfileExists()
        && userProfile().role == 'admin'
        && userProfile().isActive == true;
    }

    function isTeacher() {
      return userProfileExists()
        && userProfile().role == 'teacher'
        && userProfile().isActive == true;
    }

    function isActiveStudent() {
      return userProfileExists()
        && userProfile().role == 'student'
        && userProfile().isActive == true;
    }

    function isStudentInClass(classId) {
      return isActiveStudent()
        && userProfile().classId == classId;
    }

    function teacherHasSubject(subject) {
      return isTeacher()
        && userProfile().subjects is list
        && userProfile().subjects.hasAny([subject]);
    }

    function isActiveClass(classId) {
      return exists(/databases/$(database)/documents/classes/$(classId))
        && get(/databases/$(database)/documents/classes/$(classId)).data.isActive == true;
    }

    function isPublishReady(data) {
      return data.status == 'published'
        && data.title is string
        && data.title.size() > 0
        && data.questions is list
        && data.questionCount is int
        && data.completedQuestionCount is int
        && data.questions.size() == data.questionCount
        && data.completedQuestionCount == data.questionCount;
    }

    function hasSessionAttempt(sessionId, classId) {
      let attemptPath = /databases/$(database)/documents/testAttempts/$(sessionId + '_' + request.auth.uid);

      return isStudentInClass(classId)
        && exists(attemptPath)
        && get(attemptPath).data.sessionId == sessionId
        && get(attemptPath).data.studentId == request.auth.uid
        && get(attemptPath).data.classId == classId
        && get(attemptPath).data.status in ['in_progress', 'break', 'completed', 'blocked'];
    }

    match /users/{userId} {
      allow get: if isSignedIn() && (request.auth.uid == userId || isAdmin());
      allow list: if isAdmin();
      allow create, update, delete: if isAdmin();
    }

    match /classes/{classId} {
      allow read: if isAdmin() || isStudentInClass(classId);
      allow create, update, delete: if isAdmin();
    }

    match /tests/{testId} {
      allow read: if isAdmin()
        || (isTeacher() && resource.data.teacherId == request.auth.uid);

      allow create: if isAdmin()
        || (
          teacherHasSubject(request.resource.data.subject)
          && request.resource.data.teacherId == request.auth.uid
          && request.resource.data.createdBy == request.auth.uid
          && (request.resource.data.status == 'draft' || isPublishReady(request.resource.data))
        );

      allow update: if isAdmin()
        || (
          isTeacher()
          && resource.data.teacherId == request.auth.uid
          && resource.data.status == 'draft'
          && request.resource.data.teacherId == request.auth.uid
          && request.resource.data.createdBy == request.auth.uid
          && teacherHasSubject(request.resource.data.subject)
          && (request.resource.data.status == 'draft' || isPublishReady(request.resource.data))
        );

      allow delete: if isAdmin()
        || (
          isTeacher()
          && resource.data.teacherId == request.auth.uid
          && resource.data.status == 'draft'
        );
    }

    match /testSessions/{sessionId} {
      allow read: if isAdmin();

      allow create: if isAdmin()
        && request.resource.data.keys().hasAll([
          'title', 'classId', 'className', 'grade', 'academicYear',
          'plannedAt', 'blocks', 'subjects', 'accessCode', 'status',
          'createdBy', 'createdAt', 'participantCount'
        ])
        && request.resource.data.title is string
        && request.resource.data.title.size() > 0
        && request.resource.data.title.size() <= 100
        && request.resource.data.classId is string
        && isActiveClass(request.resource.data.classId)
        && request.resource.data.plannedAt is timestamp
        && request.resource.data.subjects is list
        && request.resource.data.subjects.size() >= 1
        && request.resource.data.subjects.size() <= 20
        && request.resource.data.blocks is list
        && request.resource.data.blocks.size() >= 1
        && request.resource.data.blocks.size() <= 4
        && request.resource.data.accessCode is string
        && request.resource.data.accessCode.size() == 8
        && request.resource.data.status == 'scheduled'
        && request.resource.data.createdBy == request.auth.uid
        && request.resource.data.participantCount == 0;

      allow update, delete: if isAdmin();
    }

    match /studentSessions/{sessionId} {
      allow get, list: if isAdmin()
        || (
          isStudentInClass(resource.data.classId)
          && isActiveClass(resource.data.classId)
        );

      allow create: if isAdmin()
        && request.resource.data.keys().hasAll([
          'title', 'classId', 'className', 'grade', 'academicYear',
          'plannedAt', 'blocks', 'subjects', 'status', 'createdBy', 'createdAt'
        ])
        && !request.resource.data.keys().hasAny(['accessCode'])
        && request.resource.data.title is string
        && request.resource.data.title.size() > 0
        && request.resource.data.classId is string
        && isActiveClass(request.resource.data.classId)
        && request.resource.data.plannedAt is timestamp
        && request.resource.data.subjects is list
        && request.resource.data.subjects.size() >= 1
        && request.resource.data.subjects.size() <= 20
        && request.resource.data.blocks is list
        && request.resource.data.blocks.size() >= 1
        && request.resource.data.blocks.size() <= 4
        && request.resource.data.status == 'scheduled'
        && request.resource.data.createdBy == request.auth.uid;

      allow update, delete: if isAdmin();
    }

    match /sessionAccess/{accessCode} {
      allow get: if isAdmin()
        || (
          resource.data.classId is string
          && isStudentInClass(resource.data.classId)
          && isActiveClass(resource.data.classId)
        );

      allow list: if isAdmin();

      allow create: if isAdmin()
        && accessCode.size() == 8
        && request.resource.data.keys().hasOnly([
          'sessionId', 'classId', 'createdBy', 'createdAt'
        ])
        && request.resource.data.keys().hasAll([
          'sessionId', 'classId', 'createdBy', 'createdAt'
        ])
        && request.resource.data.sessionId is string
        && request.resource.data.classId is string
        && request.resource.data.createdBy == request.auth.uid
        && request.resource.data.createdAt is timestamp
        && isActiveClass(request.resource.data.classId)
        && existsAfter(/databases/$(database)/documents/testSessions/$(request.resource.data.sessionId))
        && getAfter(/databases/$(database)/documents/testSessions/$(request.resource.data.sessionId)).data.classId == request.resource.data.classId
        && getAfter(/databases/$(database)/documents/testSessions/$(request.resource.data.sessionId)).data.accessCode == accessCode
        && existsAfter(/databases/$(database)/documents/studentSessions/$(request.resource.data.sessionId))
        && getAfter(/databases/$(database)/documents/studentSessions/$(request.resource.data.sessionId)).data.classId == request.resource.data.classId;

      allow update, delete: if isAdmin();
    }

   match /sessionTestCopies/{copyId} {
  allow get: if isAdmin()
    || (
      resource.data.sessionId is string
      && resource.data.classId is string
      && resource.data.testId is string
      && isActiveClass(resource.data.classId)
      && hasSessionAttempt(
        resource.data.sessionId,
        resource.data.classId
      )
      && copyId == resource.data.sessionId + '_' + resource.data.testId
    );

  allow list: if isAdmin();

  allow create: if isAdmin()
    && request.resource.data.keys().hasOnly([
      'sessionId',
      'classId',
      'testId',
      'title',
      'description',
      'subject',
      'structureVersion',
      'questionCount',
      'questions',
      'taskGroups',
      'createdAt'
    ])
    && request.resource.data.keys().hasAll([
      'sessionId',
      'classId',
      'testId',
      'title',
      'description',
      'subject',
      'structureVersion',
      'questionCount',
      'questions',
      'createdAt'
    ])
    && request.resource.data.sessionId is string
    && request.resource.data.classId is string
    && request.resource.data.testId is string
    && request.resource.data.title is string
    && request.resource.data.subject is string
    && request.resource.data.description is string
    && request.resource.data.questions is list
    && request.resource.data.questionCount is int
    && request.resource.data.questions.size() > 0
    && request.resource.data.questions.size() == request.resource.data.questionCount
    && (
      !('taskGroups' in request.resource.data)
      || request.resource.data.taskGroups is list
    )
    && request.resource.data.createdAt is timestamp
    && copyId == request.resource.data.sessionId + '_' + request.resource.data.testId
    && isActiveClass(request.resource.data.classId)
    && existsAfter(
      /databases/$(database)/documents/testSessions/$(request.resource.data.sessionId)
    )
    && getAfter(
      /databases/$(database)/documents/testSessions/$(request.resource.data.sessionId)
    ).data.classId == request.resource.data.classId
    && existsAfter(
      /databases/$(database)/documents/studentSessions/$(request.resource.data.sessionId)
    )
    && getAfter(
      /databases/$(database)/documents/studentSessions/$(request.resource.data.sessionId)
    ).data.classId == request.resource.data.classId;

  allow update, delete: if isAdmin();
}
    match /testAttempts/{attemptId} {
      allow get: if isAdmin()
        || (
          isActiveStudent()
          && attemptId.matches('^.+_' + request.auth.uid + '$')
        );

      allow list: if isAdmin();

      allow create: if isSignedIn()
        && isStudentInClass(request.resource.data.classId)
        && attemptId == request.resource.data.sessionId + '_' + request.auth.uid
        && request.resource.data.studentId == request.auth.uid
        && request.resource.data.keys().hasAll([
          'sessionId', 'studentId', 'classId', 'accessCode', 'status',
          'startAt', 'currentBlock', 'currentTestIndex', 'answers',
          'violationCount', 'lastUpdatedAt'
        ])
        && request.resource.data.keys().hasOnly([
          'sessionId', 'studentId', 'classId', 'accessCode', 'status',
          'startAt', 'currentBlock', 'currentTestIndex', 'answers',
          'violationCount', 'lastUpdatedAt'
        ])
        && request.resource.data.sessionId is string
        && request.resource.data.classId is string
        && request.resource.data.accessCode is string
        && request.resource.data.status == 'in_progress'
        && request.resource.data.currentBlock == 1
        && request.resource.data.currentTestIndex == 0
        && request.resource.data.answers is map
        && request.resource.data.violationCount == 0
        && request.resource.data.startAt == request.time
        && request.resource.data.lastUpdatedAt == request.time
        && !exists(/databases/$(database)/documents/testAttempts/$(attemptId))
        && exists(/databases/$(database)/documents/sessionAccess/$(request.resource.data.accessCode))
        && get(/databases/$(database)/documents/sessionAccess/$(request.resource.data.accessCode)).data.sessionId == request.resource.data.sessionId
        && get(/databases/$(database)/documents/sessionAccess/$(request.resource.data.accessCode)).data.classId == request.resource.data.classId
        && exists(/databases/$(database)/documents/studentSessions/$(request.resource.data.sessionId))
        && get(/databases/$(database)/documents/studentSessions/$(request.resource.data.sessionId)).data.classId == request.resource.data.classId
        && get(/databases/$(database)/documents/studentSessions/$(request.resource.data.sessionId)).data.status in ['scheduled', 'active']
        && get(/databases/$(database)/documents/studentSessions/$(request.resource.data.sessionId)).data.plannedAt <= request.time;

      allow update: if isAdmin()
        || (
          isStudentInClass(resource.data.classId)
          && resource.data.studentId == request.auth.uid
          && request.resource.data.sessionId == resource.data.sessionId
          && request.resource.data.studentId == resource.data.studentId
          && request.resource.data.classId == resource.data.classId
          && request.resource.data.accessCode == resource.data.accessCode
          && request.resource.data.startAt == resource.data.startAt
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly([
            'status',
            'currentBlock',
            'currentTestIndex',
            'currentQuestionIndex',
            'selectedOptionalTestIds',
            'answers',
            'violationCount',
            'lastUpdatedAt',
            'blockStartedAt',
            'blockResults',
            'block1Completed',
            'block2Completed',
            'block3Completed',
            'block4Completed',
            'completedAt',
            'totalScore',
            'totalMaxScore',
            'averageScore',
            'averagePercent'
          ])
          && request.resource.data.status in ['in_progress', 'break', 'completed', 'blocked']
          && request.resource.data.currentBlock is int
          && request.resource.data.currentTestIndex is int
          && request.resource.data.answers is map
          && request.resource.data.violationCount is int
          && request.resource.data.violationCount >= resource.data.violationCount
          && request.resource.data.lastUpdatedAt == request.time
          && (
            !('currentQuestionIndex' in request.resource.data)
            || (
              request.resource.data.currentQuestionIndex is int
              && request.resource.data.currentQuestionIndex >= 0
            )
          )
          && (
            !('selectedOptionalTestIds' in request.resource.data)
            || request.resource.data.selectedOptionalTestIds == null
            || request.resource.data.selectedOptionalTestIds is list
          )
          && (!('blockStartedAt' in request.resource.data) || request.resource.data.blockStartedAt is timestamp)
          && (!('blockResults' in request.resource.data) || request.resource.data.blockResults is map)
          && (!('block1Completed' in request.resource.data) || request.resource.data.block1Completed is bool)
          && (!('block2Completed' in request.resource.data) || request.resource.data.block2Completed is bool)
          && (!('block3Completed' in request.resource.data) || request.resource.data.block3Completed is bool)
          && (!('block4Completed' in request.resource.data) || request.resource.data.block4Completed is bool)
          && (!('completedAt' in request.resource.data) || request.resource.data.completedAt is timestamp)
          && (!('totalScore' in request.resource.data) || request.resource.data.totalScore is number)
          && (!('totalMaxScore' in request.resource.data) || request.resource.data.totalMaxScore is number)
          && (!('averageScore' in request.resource.data) || request.resource.data.averageScore is number)
          && (!('averagePercent' in request.resource.data) || request.resource.data.averagePercent is number)
        );

      allow delete: if isAdmin();
    }

    match /sessionAnswerKeys/{keyId} {
      allow get: if isAdmin()
        || (
          resource.data.sessionId is string
          && resource.data.classId is string
          && resource.data.testId is string
          && keyId == resource.data.sessionId + '_' + resource.data.testId
          && hasSessionAttempt(resource.data.sessionId, resource.data.classId)
        );

      allow list: if isAdmin();
      allow create, update, delete: if isAdmin();
    }

    match /testResults/{resultId} {
      allow get, list: if isAdmin()
        || (
          isActiveStudent()
          && resource.data.studentId == request.auth.uid
          && resource.data.status == 'published'
        );

      allow create: if isAdmin()
        || (
          isActiveStudent()
          && request.resource.data.studentId == request.auth.uid
          && request.resource.data.sessionId is string
          && request.resource.data.classId is string
          && request.resource.data.status == 'published'
          && resultId == request.resource.data.sessionId + '_' + request.auth.uid
          && request.resource.data.keys().hasAll([
            'studentId',
            'sessionId',
            'sessionTitle',
            'classId',
            'className',
            'subjects',
            'totalScore',
            'totalMaxScore',
            'averageScore',
            'averagePercent',
            'status',
            'completedAt',
            'scoredAt'
          ])
          && request.resource.data.subjects is list
          && request.resource.data.totalScore is number
          && request.resource.data.totalMaxScore is number
          && request.resource.data.averageScore is number
          && request.resource.data.averagePercent is number
          && hasSessionAttempt(request.resource.data.sessionId, request.resource.data.classId)
        );

      allow update: if isAdmin()
        || (
          isActiveStudent()
          && resource.data.studentId == request.auth.uid
          && request.resource.data.studentId == request.auth.uid
          && request.resource.data.sessionId == resource.data.sessionId
          && request.resource.data.classId is string
          && resultId == request.resource.data.sessionId + '_' + request.auth.uid
          && request.resource.data.status == 'published'
          && hasSessionAttempt(request.resource.data.sessionId, request.resource.data.classId)
        );

      allow delete: if isAdmin();
    }
  }
}

import Capacitor
import CloudKit
import CryptoKit
import UIKit

private let containerID = "iCloud.com.example.together"
private let shareTitle = "Together · Shared posts and activity"
private let zonePrefix = "together-"

#if targetEnvironment(simulator)
// Calling CKContainer without the CloudKit entitlement can raise an exception.
// Opt in only when running a provisioned build from Xcode.
private let simulatorCloudKit = ProcessInfo.processInfo.arguments.contains("-TogetherCloudKitSimulator")
#endif

private func validID(_ value: String) -> Bool {
    value.utf8.count == 64 && value.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
}

private struct Entry: Codable {
    let id: String
    let value: String

    var valid: Bool {
        validID(id) && value.utf8.count <= 16_384 &&
            (try? JSONSerialization.jsonObject(with: Data(value.utf8))) is [String: Any]
    }
}

private enum SharingError: Error {
    case signIn, unavailable, conflict, malformed, wrongPermissions, differentPair, interrupted, throttled

    var message: String {
        switch self {
        case .signIn: return "Sign in to iCloud on this iPhone to share with your partner."
        case .unavailable: return "iCloud is temporarily unavailable. Try again in a moment."
        case .conflict: return "You already have a share for this album. Stop sharing before joining a different one."
        case .malformed: return "Together couldn’t read the shared activity. Your changes are saved on this iPhone."
        case .wrongPermissions: return "Invite just your partner with permission to make changes."
        case .differentPair: return "This album was paired with a different iCloud account or partner. Restore the original pair to sync. To start over, disconnect this album first. Disconnecting deletes local activity, including unsent posts."
        case .interrupted: return "iCloud sharing changed. Check the invitation and sync again."
        case .throttled: return "iCloud asked Together to wait. Sync will retry automatically."
        }
    }
}

private func message(for error: Error) -> String {
    if let problem = error as? SharingError { return problem.message }
    if let nested = (error as? CKError)?.partialErrorsByItemID?.values.first(where: {
        ($0 as? CKError)?.code != .batchRequestFailed
    }) { return message(for: nested) }
    switch (error as? CKError)?.code {
    case .notAuthenticated: return SharingError.signIn.message
    case .quotaExceeded: return "The album owner needs more iCloud storage to share activity."
    case .permissionFailure: return "Check that you can make changes to this iCloud share."
    case .userDeletedZone, .zoneNotFound, .unknownItem: return SharingError.interrupted.message
    case .requestRateLimited, .serviceUnavailable: return SharingError.throttled.message
    case .limitExceeded: return "An item was too large for iCloud. Pending activity is still on this iPhone."
    default: return "Couldn’t reach iCloud. Check your connection and try again."
    }
}

private struct Room {
    let database: CKDatabase
    let share: CKShare

    var peers: [CKShare.Participant] {
        share.participants.filter {
            $0.role != .owner && ($0.acceptanceStatus == .pending || $0.acceptanceStatus == .accepted)
        }
    }

    var hasOnePrivateEditor: Bool {
        let others = peers
        if let current = share.currentUserParticipant, database.databaseScope == .shared {
            guard current.role == .privateUser, current.permission == .readWrite,
                  current.acceptanceStatus == .accepted else { return false }
        }
        return share.publicPermission == .none && others.count == 1 &&
            others[0].role == .privateUser && others[0].permission == .readWrite
    }

    var partner: CKShare.Participant? { database.databaseScope == .shared ? share.owner : peers.first }
    var partnerRecordName: String? { partner?.userIdentity.userRecordID?.recordName }
}

private enum Exchange {
    case local, waiting, connected([Entry])
}

// Keep the change token alongside the exact snapshot it represents. A restart reads the zone afresh.
private struct Snapshot {
    let account: CKRecord.ID
    let zone: CKRecordZone.ID
    let shareTag: String?
    var token: CKServerChangeToken?
    var events: [String: String] = [:]

    mutating func refresh(from database: CKDatabase) async throws {
        repeat {
            let page = try await database.recordZoneChanges(inZoneWith: zone, since: token)
            for result in page.modificationResultsByID.values {
                let record = try result.get().record
                guard record.recordType == "TogetherEvent", let payload = record["payload"] as? String else { continue }
                let entry = Entry(id: record.recordID.recordName, value: payload)
                if entry.valid { events[entry.id] = entry.value }
            }
            for removal in page.deletions {
                events.removeValue(forKey: removal.recordID.recordName)
            }
            token = page.changeToken
            if !page.moreComing { break }
        } while true
    }

    mutating func append(_ pending: [Entry], to database: CKDatabase,
                         validate: () async throws -> Void) async throws {
        var additions: [CKRecord] = []
        var bytes = 0
        for event in pending {
            if let existing = events[event.id] {
                guard matchesPostRetry(existing, event.value) else { throw SharingError.malformed }
                continue
            }
            // Leave ample headroom for CloudKit metadata and encoded strings.
            if additions.count >= 100 || bytes + event.value.utf8.count > 512 * 1024 {
                try await save(additions, to: database, validate: validate)
                additions.removeAll(keepingCapacity: true)
                bytes = 0
            }
            let id = CKRecord.ID(recordName: event.id, zoneID: zone)
            let record = CKRecord(recordType: "TogetherEvent", recordID: id)
            record["payload"] = event.value as CKRecordValue
            additions.append(record)
            bytes += event.value.utf8.count
            events[event.id] = event.value
        }
        if !additions.isEmpty { try await save(additions, to: database, validate: validate) }
    }

    private func save(_ batch: [CKRecord], to database: CKDatabase,
                      validate: () async throws -> Void) async throws {
        try await validate()
        do {
            let result = try await database.modifyRecords(saving: batch, deleting: [],
                                                          savePolicy: .ifServerRecordUnchanged, atomically: true)
            for record in batch {
                guard let outcome = result.saveResults[record.recordID] else { throw SharingError.interrupted }
                _ = try outcome.get()
            }
        } catch let error as CKError where error.code == .limitExceeded && batch.count > 1 {
            let middle = batch.count / 2
            try await save(Array(batch[..<middle]), to: database, validate: validate)
            try await save(Array(batch[middle...]), to: database, validate: validate)
        }
    }
}

private actor AlbumCloud {
    private lazy var container = CKContainer(identifier: containerID)
    private var snapshot: Snapshot?
    private var revision = 0
    private var startedThisSession: String?
    private var retryAfter = Date.distantPast

    func invalidate() {
        revision += 1
        snapshot = nil
    }

    private func bindingKey(_ name: String) -> String { "TogetherSync.pair." + name }

    // Only called after local album data and its pending posts have been removed.
    func resetBinding(_ name: String) {
        invalidate()
        UserDefaults.standard.removeObject(forKey: bindingKey(name))
    }

    private func bind(_ name: String, account: CKRecord.ID, room: Room) throws {
        guard name.hasPrefix(zonePrefix) else { return }
        func fingerprint(_ id: String) -> String {
            Data(SHA256.hash(data: Data((name + ":" + id).utf8))).base64EncodedString()
        }
        let key = bindingKey(name)
        let stored = UserDefaults.standard.dictionary(forKey: key)
        guard let saved = (stored ?? [:]) as? [String: String],
              let participant = room.partner, !participant.participantID.isEmpty else {
            throw SharingError.differentPair
        }
        var pair = ["account": fingerprint(account.recordName),
                    "owner": fingerprint(room.share.recordID.zoneID.ownerName),
                    "participant": fingerprint(participant.participantID)]
        // CloudKit can omit userRecordID. Still enforce its share-specific
        // participant identifier, and keep a previously established account ID.
        pair["partner"] = room.partnerRecordName.map(fingerprint) ?? saved["partner"]
        for (field, value) in saved where pair[field] != value { throw SharingError.differentPair }
        if pair != saved { UserDefaults.standard.set(pair, forKey: key) }
    }

    private func requireAccount() async throws {
        #if targetEnvironment(simulator)
        guard simulatorCloudKit else { throw SharingError.unavailable }
        #endif
        guard Date() >= retryAfter else { throw SharingError.throttled }
        switch try await container.accountStatus() {
        case .available: return
        case .noAccount, .restricted: throw SharingError.signIn
        default: throw SharingError.unavailable
        }
    }

    // A participant's zone belongs to the original owner. Always use the ID returned by CloudKit.
    private func existing(_ name: String) async throws -> Room? {
        let shared = container.sharedCloudDatabase
        let matches = try await shared.allRecordZones().filter { $0.zoneID.zoneName == name }
        guard matches.count <= 1 else { throw SharingError.conflict }
        let database = matches.isEmpty ? container.privateCloudDatabase : shared
        let id: CKRecord.ID
        if let accepted = matches.first {
            id = CKRecord.ID(recordName: CKRecordNameZoneWideShare, zoneID: accepted.zoneID)
        } else {
            let zones = try await database.allRecordZones()
            guard let reference = zones.first(where: { $0.zoneID.zoneName == name })?.share else { return nil }
            id = reference.recordID
        }
        guard let share = try await database.record(for: id) as? CKShare else { throw SharingError.malformed }
        return Room(database: database, share: share)
    }

    func prepare(_ name: String) async throws -> CKShare {
        try await requireAccount()
        if let room = try await existing(name) { return room.share }
        let database = container.privateCloudDatabase
        let zone = try await database.save(CKRecordZone(zoneName: name))
        let share = CKShare(recordZoneID: zone.zoneID)
        share.publicPermission = .none
        share[CKShare.SystemFieldKey.title] = shareTitle as CKRecordValue
        guard let saved = try await database.save(share) as? CKShare else { throw SharingError.malformed }
        return saved
    }

    func accept(_ invitation: CKShare.Metadata) async throws {
        try await requireAccount()
        if invitation.participantStatus == .accepted { return }
        if let current = try await existing(invitation.share.recordID.zoneID.zoneName), !current.peers.isEmpty {
            throw SharingError.conflict
        }
        _ = try await container.accept(invitation)
    }

    func sync(_ name: String, pending: [Entry]) async throws -> Exchange {
        #if targetEnvironment(simulator)
        if !simulatorCloudKit { return .local }
        #endif
        revision += 1
        let attempt = revision
        do {
            return try await exchange(name, pending: pending, attempt: attempt)
        } catch {
            if let seconds = (error as? CKError)?.retryAfterSeconds {
                retryAfter = max(retryAfter, Date().addingTimeInterval(seconds))
            }
            if attempt == revision { snapshot = nil }
            throw error
        }
    }

    private func exchange(_ name: String, pending: [Entry], attempt: Int) async throws -> Exchange {
        try await requireAccount()
        let account = try await container.userRecordID()
        guard let room = try await existing(name), !room.peers.isEmpty else {
            if attempt == revision { snapshot = nil }
            return .local
        }
        guard room.hasOnePrivateEditor else { throw SharingError.wrongPermissions }
        // Sending an invitation reserves the room, but only an accepted share
        // should receive the posts queued on this iPhone.
        guard room.peers.first?.acceptanceStatus == .accepted else {
            if attempt == revision { snapshot = nil }
            return .waiting
        }
        guard attempt == revision else { throw SharingError.interrupted }
        try bind(name, account: account, room: room)
        let zone = room.share.recordID.zoneID
        let tag = room.share.recordChangeTag
        var state = Snapshot(account: account, zone: zone, shareTag: tag)
        if let cached = snapshot, cached.account == account, cached.zone == zone,
           tag != nil, cached.shareTag == tag { state = cached }
        do {
            try await state.refresh(from: room.database)
        } catch let error as CKError where error.code == .changeTokenExpired {
            state = Snapshot(account: account, zone: zone, shareTag: tag)
            try await state.refresh(from: room.database)
        }
        try await state.append(pending, to: room.database) {
            // A long paged download can outlive a share, account or app session.
            guard attempt == self.revision, try await self.container.userRecordID() == account,
                  let current = try await room.database.record(for: room.share.recordID) as? CKShare,
                  current.recordChangeTag == tag, attempt == self.revision else {
                throw SharingError.interrupted
            }
        }
        guard attempt == revision else { throw SharingError.interrupted }
        snapshot = state
        return .connected(state.events.map { Entry(id: $0.key, value: $0.value) })
    }
}

@objc(TogetherSyncPlugin)
final class TogetherSyncPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TogetherSyncPlugin"
    let jsName = "TogetherSync"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkSharing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hash", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "invite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resetBinding", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise)
    ]
    private let cloud = AlbumCloud()

    override func load() {
        super.load()
        NotificationCenter.default.addObserver(self, selector: #selector(accountChanged(_:)),
                                               name: .CKAccountChanged, object: nil)
    }

    @objc private func accountChanged(_ notification: Notification) {
        Task { @MainActor in
            await cloud.invalidate()
            await checks.invalidate()
            changed()
        }
    }

    @objc func resetBinding(_ call: CAPPluginCall) {
        guard let room = call.getString("room"), validID(room) else {
            call.reject(SharingError.malformed.message)
            return
        }
        Task {
            await cloud.resetBinding(zonePrefix + room)
            call.resolve()
        }
    }

    @objc func hash(_ call: CAPPluginCall) {
        guard let values = call.getArray("values", String.self), values.count <= 1_000,
              values.allSatisfy({ $0.utf8.count <= 1_024 }) else {
            call.reject("Invalid identifier batch.")
            return
        }
        let digests = values.map { value in
            SHA256.hash(data: Data(value.utf8)).map { String(format: "%02x", $0) }.joined()
        }
        call.resolve(["digests": digests])
    }

    @objc func sync(_ call: CAPPluginCall) {
        guard let room = call.getString("room"), validID(room),
              let entries = try? call.decode([Entry].self, for: "entries"),
              entries.allSatisfy({ $0.valid }) else {
            call.reject(SharingError.malformed.message)
            return
        }
        // The journal is durable on this phone. Don't send every previous
        // Daily photo across the web view bridge on each foreground sync.
        let known = Set(call.getArray("knownSpaces", String.self) ?? [])
        Task {
            do {
                switch try await cloud.sync(zonePrefix + room, pending: entries) {
                case .local:
                    call.resolve(["connected": false, "entries": []])
                case .waiting:
                    call.resolve(["connected": false, "waiting": true, "entries": []])
                case .connected(let result):
                    let rows = result.filter { !known.contains($0.id) }.map { ["id": $0.id, "value": $0.value] }
                    call.resolve(["connected": true, "entries": rows])
                }
            } catch {
                call.reject(message(for: error))
            }
        }
    }

    private let checks = AlbumCloud()
    @objc func checkSharing(_ call: CAPPluginCall) {
        guard let action = call.getString("action"),
              ["inspect", "start", "invite", "reply", "remove"].contains(action) else {
            call.reject("Unknown sharing check.")
            return
        }
        let expected = call.getString("checkID")
        Task { @MainActor in
            do {
                let result = try await checks.check(action, expected: expected)
                if let share = result.share {
                    showShare(share, call: call, response: result.response)
                } else {
                    call.resolve(result.response)
                }
            } catch {
                call.reject(message(for: error))
            }
        }
    }

    @MainActor private func confirmTest(_ invitation: CKShare.Metadata) {
        let sender = invitation.ownerIdentity.nameComponents.map {
            PersonNameComponentsFormatter().string(from: $0)
        } ?? ""
        let label = sender.isEmpty ? "iCloud sharing check" : "Test sharing with \(sender)?"
        let dialog = UIAlertController(title: label, message:
            "Only continue if you recognize the sender. You’ll join a separate iCloud test and send five sample replies. Apple may show your account identity. No personal posts or photos are sent.",
            preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        dialog.addAction(UIAlertAction(title: "Send test reply", style: .default) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                do {
                    try await self.checks.sendTestReply(invitation)
                    self.alert("Test reply saved", "Refresh the test on the first device to verify delivery.")
                } catch {
                    self.alert("Test incomplete", message(for: error) + " Reopen this test invitation to retry.")
                }
            }
        })
        presenter?.present(dialog, animated: true)
    }

    @objc func invite(_ call: CAPPluginCall) {
        guard let room = call.getString("room"), validID(room) else {
            call.reject(SharingError.malformed.message)
            return
        }
        Task { @MainActor in
            do {
                let share = try await cloud.prepare(zonePrefix + room)
                showShare(share, call: call, response: [:])
            } catch {
                call.reject(message(for: error))
            }
        }
    }

    @MainActor private func showShare(_ share: CKShare, call: CAPPluginCall, response: JSObject) {
        guard let presenter = bridge?.viewController, presenter.presentedViewController == nil else {
            call.reject("Close the current sheet and try again.")
            return
        }
        let sheet = UICloudSharingController(share: share, container: CKContainer(identifier: containerID))
        sheet.delegate = self
        sheet.availablePermissions = [.allowPrivate, .allowReadWrite]
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = presenter.view
            popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY,
                                        width: 0, height: 0)
            popover.permittedArrowDirections = []
        }
        presenter.present(sheet, animated: true) { call.resolve(response) }
    }

    @MainActor func open(_ invitation: CKShare.Metadata) {
        let id = invitation.share.recordID
        let check = SharingProbe(name: id.zoneID.zoneName) != nil
        guard invitation.containerIdentifier == containerID, id.recordName == CKRecordNameZoneWideShare,
              check || (id.zoneID.zoneName.hasPrefix(zonePrefix) && validID(String(id.zoneID.zoneName.dropFirst(zonePrefix.count)))),
              invitation.participantPermission == .readWrite, invitation.participantRole == .privateUser,
              invitation.share.publicPermission == .none else {
            alert("Can’t join this share", "Ask your partner for a private invitation with editing access.")
            return
        }
        if check {
            confirmTest(invitation)
            return
        }
        if invitation.participantStatus == .accepted {
            changed()
            alert("Already joined", "Use the same primary album on both iPhones to sync activity.")
            return
        }
        let owner = invitation.ownerIdentity.nameComponents.map { PersonNameComponentsFormatter().string(from: $0) } ?? ""
        let title = owner.isEmpty ? "Join this private share?" : "Share with \(owner)?"
        let dialog = UIAlertController(title: title, message:
            "Only join if this invitation is from your partner. With the same primary album, you’ll share past and future likes, comments, Daily photos, Connect answers and posted workout summaries. This includes posts saved before pairing.",
            preferredStyle: .alert)
        dialog.addAction(UIAlertAction(title: "Cancel", style: .cancel))
        dialog.addAction(UIAlertAction(title: "Join and share", style: .default) { [weak self] _ in
            self?.join(invitation)
        })
        presenter?.present(dialog, animated: true)
    }

    @MainActor private func join(_ invitation: CKShare.Metadata) {
        Task { @MainActor in
            do {
                try await cloud.accept(invitation)
                changed()
                alert("Invitation accepted", "Use the same primary album on both iPhones to sync activity.")
            } catch {
                alert("Can’t join this share", message(for: error))
            }
        }
    }

    @MainActor private var presenter: UIViewController? {
        var current = bridge?.viewController
        while let visible = current?.presentedViewController { current = visible }
        return current
    }

    @MainActor private func alert(_ title: String, _ detail: String) {
        let alert = UIAlertController(title: title, message: detail, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        presenter?.present(alert, animated: true)
    }

    private func changed() { notifyListeners("shareChanged", data: [:], retainUntilConsumed: true) }
}

extension TogetherSyncPlugin: UICloudSharingControllerDelegate {
    func itemTitle(for csc: UICloudSharingController) -> String? {
        SharingProbe(name: csc.share?.recordID.zoneID.zoneName ?? "") == nil ? shareTitle : SharingProbe.title
    }
    func cloudSharingControllerDidSaveShare(_ csc: UICloudSharingController) { changed() }
    func cloudSharingControllerDidStopSharing(_ csc: UICloudSharingController) { changed() }

    @MainActor func cloudSharingController(_ csc: UICloudSharingController, failedToSaveShareWithError error: Error) {
        alert("Couldn’t update sharing", message(for: error))
    }
}

// Test traffic uses the same record type, zone reader, retry checks and batch
// writer as real posts. Only generated fixtures can enter these isolated zones.
private struct CheckResult {
    let state: String
    var name: String? = nil
    var canReply = false
    var sameAccountReply = false
    var reopened = false
    var share: CKShare? = nil

    var response: JSObject {
        var values: JSObject = ["state": state, "canReply": canReply, "sameAccountReply": sameAccountReply,
                                "reopened": reopened]
        if let name { values["checkID"] = name }
        return values
    }
}

private extension AlbumCloud {
    func check(_ action: String, expected: String?) async throws -> CheckResult {
        try await requireAccount()
        let owner = try await container.userRecordID()
        let db = container.privateCloudDatabase
        let zones = try await db.allRecordZones().filter { SharingProbe(name: $0.zoneID.zoneName) != nil }
        let probe: SharingProbe
        let zone: CKRecordZone
        let newRun = zones.isEmpty && action == "start"
        if newRun {
            probe = SharingProbe()
            zone = try await db.save(CKRecordZone(zoneName: probe.name))
            startedThisSession = probe.name
            UserDefaults.standard.set(probe.name, forKey: "TogetherSync.startedTest")
        } else {
            guard let existing = zones.first(where: { expected == nil || $0.zoneID.zoneName == expected }),
                  let run = SharingProbe(name: existing.zoneID.zoneName) else {
                if action == "inspect" { return CheckResult(state: "none") }
                throw SharingError.interrupted
            }
            zone = existing
            probe = run
        }
        guard newRun || action == "inspect" || action == "start" || expected == probe.name else {
            throw SharingError.interrupted
        }
        let startedHere = UserDefaults.standard.string(forKey: "TogetherSync.startedTest") == probe.name
        if action == "remove" {
            guard try await container.userRecordID() == owner else { throw SharingError.interrupted }
            try await db.deleteRecordZone(withID: zone.zoneID)
            if startedHere { UserDefaults.standard.removeObject(forKey: "TogetherSync.startedTest") }
            return CheckResult(state: "none")
        }
        var snapshot = Snapshot(account: owner, zone: zone.zoneID, shareTag: nil)
        try await snapshot.refresh(from: db)
        if newRun || action == "reply" {
            if !newRun && (startedHere || !probe.matches(.original, in: snapshot.events)) {
                throw SharingError.interrupted
            }
            let side: SharingProbe.Side = newRun ? .original : .sameAccount
            let entries = probe.fixtures(side).map { Entry(id: $0.key, value: $0.value) }
            try await snapshot.append(entries, to: db) {
                guard try await self.container.userRecordID() == owner else { throw SharingError.interrupted }
            }
            // Do not verify against the optimistic local copy used by append.
            snapshot = Snapshot(account: owner, zone: zone.zoneID, shareTag: nil)
            try await snapshot.refresh(from: db)
            guard probe.matches(side, in: snapshot.events) else {
                return CheckResult(state: "unverified", name: probe.name)
            }
        }
        guard probe.matches(.original, in: snapshot.events) else {
            return CheckResult(state: "unverified", name: probe.name)
        }
        var share: CKShare?
        if let reference = zone.share {
            guard let prior = try await db.record(for: reference.recordID) as? CKShare else {
                throw SharingError.interrupted
            }
            share = prior
        } else if action == "invite" {
            let candidate = CKShare(recordZoneID: zone.zoneID)
            candidate.publicPermission = .none
            candidate[CKShare.SystemFieldKey.title] = SharingProbe.title as CKRecordValue
            guard let saved = try await db.save(candidate) as? CKShare else { throw SharingError.interrupted }
            share = saved
        }
        var status = "local"
        if let share {
            let room = Room(database: db, share: share)
            if !room.peers.isEmpty || share.publicPermission != .none {
                guard room.hasOnePrivateEditor else {
                    // Keep the owner’s cleanup path available for a misconfigured test.
                    return CheckResult(state: "unverified", name: probe.name)
                }
                status = room.peers.first?.acceptanceStatus == .accepted ? "shared" : "waiting"
                if status == "shared", probe.matches(.partner, in: snapshot.events) {
                    // Only a remote participant can satisfy the two-account check.
                    let ids = probe.fixtures(.partner).keys.map { CKRecord.ID(recordName: $0, zoneID: zone.zoneID) }
                    let rows = try await db.records(for: ids)
                    let authors = try ids.map { id -> String in
                        guard let result = rows[id],
                              let author = try result.get().creatorUserRecordID?.recordName,
                              author != CKCurrentUserDefaultName, author != owner.recordName,
                              room.partnerRecordName == nil || room.partnerRecordName == author else {
                            throw SharingError.interrupted
                        }
                        return author
                    }
                    if Set(authors).count == 1 { status = "received" }
                }
            }
        }
        guard try await container.userRecordID() == owner else { throw SharingError.interrupted }
        return CheckResult(state: status, name: probe.name, canReply: !startedHere,
                           sameAccountReply: probe.matches(.sameAccount, in: snapshot.events),
                           reopened: startedHere && startedThisSession != probe.name,
                           share: action == "invite" ? share : nil)
    }

    func sendTestReply(_ invitation: CKShare.Metadata) async throws {
        let zone = invitation.share.recordID.zoneID
        guard let probe = SharingProbe(name: zone.zoneName) else { throw SharingError.malformed }
        try await accept(invitation)
        guard let room = try await existing(probe.name), room.database.databaseScope == .shared,
              room.share.recordID.zoneID == zone, room.hasOnePrivateEditor else { throw SharingError.interrupted }
        let user = try await container.userRecordID()
        var copy = Snapshot(account: user, zone: zone, shareTag: nil)
        try await copy.refresh(from: room.database)
        guard probe.matches(.original, in: copy.events) else { throw SharingError.interrupted }
        let replies = probe.fixtures(.partner).map { Entry(id: $0.key, value: $0.value) }
        guard case .connected = try await sync(probe.name, pending: replies) else { throw SharingError.interrupted }
        var fresh = Snapshot(account: user, zone: zone, shareTag: nil)
        try await fresh.refresh(from: room.database)
        guard probe.matches(.partner, in: fresh.events) else { throw SharingError.interrupted }
    }
}

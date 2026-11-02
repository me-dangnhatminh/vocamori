export type UiLanguage = "en" | "vi";
export { translateFixedUi } from "./fixed-ui.ts";

const messages = {
  en: {
    captionExample: "0:04 A sentence to practice.\n0:08 Another sentence.\n\nOr paste SRT/VTT captions.",
    signInAgainOnWeb: "Sign in again on Web", switchToLightTheme: "Switch to light theme", switchToDarkTheme: "Switch to dark theme", saveWordFor: "Save {word}", previewWordImported: "“{word}” imported into your account", youtubeCannotPlay: "YouTube cannot play this video (code {code}).",
    language: "Interface language", home: "Home", learning: "Learning", review: "Review", signOut: "Sign out",
    decks: "My Decks", allDecks: "All Decks", reviewAllDue: "Review All Due ({count})", allCaughtUp: "All due words reviewed.",
    quickLearn: "Quick Learn", setup: "Setup", sessionComplete: "Session complete", backToDeck: "Back to Deck", backToDecks: "Back to Decks",
    endSession: "End session", listen: "Listen", playAudio: "Play audio", checkAnswer: "Check answer", showAnswer: "Show answer",
    revealAnswer: "Reveal answer", rateReview: "Rate this review", correct: "Correct", correctAnswer: "Correct answer: {word}",
    importing: "Import into account", keepLocal: "Keep locally", continueExtension: "Continue as {email} from Extension",
    back: "Back", wordDetails: "Word details", wordRoot: "Root: {word}", englishDefinitions: "English definitions",
    noDefinitions: "No dictionary definitions are available for this word.", lookupCount: "Lookup count", tryAgain: "Try again",
    details: "Details", detailsFor: "Show details for {word}", known: "Known", markKnown: "Mark as known", removeWord: "Remove word", saveWord: "Save word",
    saveSentence: "Save sentence", saveSentenceLabel: "Save sentence to Learning Center", saving: "Saving…", savedLocally: "Saved locally",
    savedSentence: "Saved sentence", willSync: "Will sync after sign in or when online.", keyVocabulary: "Key vocabulary (click to save)",
    deleteSentence: "Delete sentence: {sentence}", deleteWordPrompt: "Remove “{word}” from your vocabulary?", deleteDeckPrompt: "Delete deck “{deck}”? Its words will move to My words.",
    localWordsPrompt: "{count} locally saved words. Import them into {email}?", extensionConflict: "Extension is signed in as {email}.",
    switchExtension: "Use {email} in Extension", keepSeparate: "Keep separate", dismiss: "Dismiss",
    moveWord: "Move {word} to a deck", editWord: "Edit {word}", deleteWord: "Delete {word}", translateInto: "Translate into {language}",
    lookup: "Look up {word}", removeRule: "Remove rule for {rule}", pronunciationFor: "Play pronunciation for {word}", definitionFor: "Show definition for {word}",
    markKnownFor: "Mark {word} as known", unmarkKnownFor: "Unmark {word} as known", removeFromVocabulary: "Remove {word} from vocabulary", moreActions: "More actions for {word}",
    meaningFor: "Meaning of {word}", contextFor: "Context for {word}", dueCount: "{count} due", cardPosition: "Card {current} of {total}",
    blacklistCount: "Blacklist ({count})", whitelistCount: "Whitelist ({count})", textMatch: "Transcript match: {score}% · {feedback}", dictationScore: "Dictation accuracy: {score}% ({correct}/{total} words)",
    checkWords: "Check these words: {words}.",
    fillContext: "Fill in the missing word:\n“{context}”", reverseContext: "No matching context. Recall the word from its meaning:\n{meaning}",
    reversePrompt: "Recall the target word:\n{meaning}", answerCorrect: "✓ Correct! “{word}”", answerExpected: "✗ Expected “{word}”",
    syncPendingError: "Saved locally; sync pending. {error}", exportedWords: "Exported {count} words to CSV.", rejectedItems: "{count} item(s) could not be synced and were kept separately.",
    previewWordSaved: "“{word}” added to your word shelf", reviewCaptionLines: "Review {count} lines and their times, then apply.",
    captionsSaved: "{count} captions loaded and saved ({used}/{max} browser slots used{evicted}).", captionsSession: "{count} captions loaded for this session. Browser storage is unavailable.", trackReplaced: "; oldest saved track was replaced",
    subtitleHistory: "☰ Subtitle History ({count})", wordLevel: "{count} words · Level {level}",
    cueText: "Cue: “{text}”", listenAndTypeCount: "Listen to the current cue and type the {count} words:",
    transcriptOrigin: "Your {kind} transcript · {storage}", transcriptFile: "file", transcriptPasted: "pasted", transcriptSaved: "saved in this browser", transcriptSession: "this session only",
    captionPosition: "Caption {current} of {total}", seekTo: "Seek to {time}", copyCaption: "Copy caption at {time}", saveCaption: "Save caption at {time}",
    cueWords: "Cue {index} · {count} words", lineStart: "Start time for line {index}", lineEnd: "End time for line {index}", lineText: "Text for line {index}", textAccuracy: "Text accuracy: {score}%.", currentMode: "Choose learning mode, current: {mode}",
  },
  vi: {
    captionExample: "0:04 Một câu để luyện tập.\n0:08 Một câu khác.\n\nHoặc dán phụ đề SRT/VTT.",
    signInAgainOnWeb: "Đăng nhập lại trên Web", switchToLightTheme: "Chuyển sang giao diện sáng", switchToDarkTheme: "Chuyển sang giao diện tối", saveWordFor: "Lưu {word}", previewWordImported: "Đã nhập “{word}” vào tài khoản", youtubeCannotPlay: "YouTube không thể phát video này (mã {code}).",
    language: "Ngôn ngữ giao diện", home: "Trang chủ", learning: "Học tập", review: "Ôn tập", signOut: "Đăng xuất",
    decks: "Bộ từ của tôi", allDecks: "Tất cả bộ từ", reviewAllDue: "Ôn tất cả từ đến hạn ({count})", allCaughtUp: "Bạn đã ôn hết từ đến hạn.",
    quickLearn: "Học nhanh", setup: "Cài đặt", sessionComplete: "Đã hoàn thành phiên học", backToDeck: "Về bộ từ", backToDecks: "Về danh sách bộ từ",
    endSession: "Kết thúc phiên", listen: "Nghe", playAudio: "Phát âm", checkAnswer: "Kiểm tra đáp án", showAnswer: "Xem đáp án",
    revealAnswer: "Lật thẻ", rateReview: "Đánh giá lần ôn", correct: "Chính xác", correctAnswer: "Đáp án đúng: {word}",
    importing: "Nhập vào tài khoản", keepLocal: "Giữ trên thiết bị", continueExtension: "Tiếp tục với {email} từ Extension",
    back: "Quay lại", wordDetails: "Chi tiết từ", wordRoot: "Gốc từ: {word}", englishDefinitions: "Định nghĩa tiếng Anh",
    noDefinitions: "Chưa có định nghĩa từ điển cho từ này.", lookupCount: "Số lần tra cứu", tryAgain: "Thử lại",
    details: "Chi tiết", detailsFor: "Xem chi tiết từ {word}", known: "Đã biết", markKnown: "Đánh dấu là đã biết", removeWord: "Xóa từ", saveWord: "Lưu từ",
    saveSentence: "Lưu câu", saveSentenceLabel: "Lưu câu vào Learning Center", saving: "Đang lưu…", savedLocally: "Đã lưu trên thiết bị",
    savedSentence: "Đã lưu câu", willSync: "Sẽ đồng bộ khi đăng nhập hoặc có mạng.", keyVocabulary: "Từ vựng chính (bấm để lưu)",
    deleteSentence: "Xóa câu: {sentence}", deleteWordPrompt: "Xóa “{word}” khỏi kho từ?", deleteDeckPrompt: "Xóa bộ từ “{deck}”? Từ sẽ chuyển về My words.",
    localWordsPrompt: "Có {count} từ được lưu trên thiết bị. Nhập vào tài khoản {email}?", extensionConflict: "Tiện ích đang đăng nhập bằng {email}.",
    switchExtension: "Dùng {email} trong tiện ích", keepSeparate: "Giữ riêng", dismiss: "Đóng",
    moveWord: "Chuyển {word} sang bộ từ", editWord: "Sửa {word}", deleteWord: "Xóa {word}", translateInto: "Dịch sang {language}",
    lookup: "Tra từ {word}", removeRule: "Xóa quy tắc cho {rule}", pronunciationFor: "Phát âm {word}", definitionFor: "Xem định nghĩa của {word}",
    markKnownFor: "Đánh dấu {word} là đã biết", unmarkKnownFor: "Bỏ đánh dấu đã biết cho {word}", removeFromVocabulary: "Xóa {word} khỏi kho từ", moreActions: "Thao tác khác với {word}",
    meaningFor: "Nghĩa của {word}", contextFor: "Ngữ cảnh của {word}", dueCount: "{count} từ đến hạn", cardPosition: "Thẻ {current} trên {total}",
    blacklistCount: "Trang bị chặn ({count})", whitelistCount: "Trang được phép ({count})", textMatch: "Độ khớp bản chép lời: {score}% · {feedback}", dictationScore: "Độ chính xác nghe chép: {score}% ({correct}/{total} từ)",
    checkWords: "Kiểm tra các từ: {words}.",
    fillContext: "Điền từ còn thiếu:\n“{context}”", reverseContext: "Không có ngữ cảnh phù hợp. Nhớ lại từ theo nghĩa:\n{meaning}",
    reversePrompt: "Nhớ lại từ cần tìm:\n{meaning}", answerCorrect: "✓ Chính xác! “{word}”", answerExpected: "✗ Đáp án: “{word}”",
    syncPendingError: "Đã lưu trên thiết bị; đang chờ đồng bộ. {error}", exportedWords: "Đã xuất {count} từ sang CSV.", rejectedItems: "Có {count} mục không thể đồng bộ và đã được giữ riêng.",
    previewWordSaved: "Đã thêm “{word}” vào kho từ", reviewCaptionLines: "Kiểm tra {count} dòng và thời gian, sau đó áp dụng.",
    captionsSaved: "Đã tải và lưu {count} câu phụ đề (đã dùng {used}/{max} vị trí trong trình duyệt{evicted}).", captionsSession: "Đã tải {count} câu phụ đề cho phiên này. Không thể lưu trên trình duyệt.", trackReplaced: "; đã thay bản cũ nhất",
    subtitleHistory: "☰ Lịch sử phụ đề ({count})", wordLevel: "{count} từ · Trình độ {level}",
    cueText: "Phụ đề: “{text}”", listenAndTypeCount: "Nghe phụ đề hiện tại và nhập {count} từ:",
    transcriptOrigin: "Bản chép lời {kind} · {storage}", transcriptFile: "từ tệp", transcriptPasted: "đã dán", transcriptSaved: "đã lưu trên trình duyệt", transcriptSession: "chỉ trong phiên này",
    captionPosition: "Phụ đề {current} trên {total}", seekTo: "Chuyển đến {time}", copyCaption: "Sao chép phụ đề tại {time}", saveCaption: "Lưu phụ đề tại {time}",
    cueWords: "Câu {index} · {count} từ", lineStart: "Thời gian bắt đầu dòng {index}", lineEnd: "Thời gian kết thúc dòng {index}", lineText: "Nội dung dòng {index}", textAccuracy: "Độ chính xác văn bản: {score}%.", currentMode: "Chọn chế độ học, hiện tại: {mode}",
  },
} as const;

export type MessageKey = keyof typeof messages.en;

export function resolveUiLanguage(value: unknown, browserLanguage = "en"): UiLanguage {
  if (value === "vi" || value === "en") return value;
  return browserLanguage.toLowerCase().split(/[-_]/)[0] === "vi" ? "vi" : "en";
}

export function t(language: UiLanguage, key: MessageKey, parameters: Record<string, string | number> = {}): string {
  return messages[language][key].replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(parameters, name) ? String(parameters[name]) : match);
}

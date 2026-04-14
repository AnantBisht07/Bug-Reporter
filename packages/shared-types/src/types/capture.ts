// console events 
export interface ConsoleEvent {
    type: 'log' | 'warn' | 'error' | 'runtime',
    message: string,
    timestamp: number;
}

// failed api/network request
export interface NetworkFailure {
    method: string;
    url: string;
    status: number;
    timestamp: number;
}

// dom context
export interface DomContext {
    selectedText?: string; // helps us to know what content user was saw, like this text is wrong or copy paste not working
    selectorHint?: string; // CSS selector for the elem the user interacter with, like button, form etc.
}

// info about user's environment
export interface PageMetadata {
    url: string; // where bug happened
    title: string; // page title
    viewport: string; // screen size
    userAgent: string; // device/browser info
}

// full bug report
export interface BugCapturePayload {
    page: PageMetadata; // where and on what device the bug occurred
    dom: DomContext; //
    consoleEvents: ConsoleEvent[]; // array of console logs
    networkFailures: NetworkFailure[]; // api issues
    userNote: string; // Human context - what they expected vs what happened
    screenshotDataUrl?: string; // base64 image, visul proof of the bug
}
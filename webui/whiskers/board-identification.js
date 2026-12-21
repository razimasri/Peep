// Identification revisions of boards other than Cambridge, by board name as
// identification reports it. Each board's identification is versioned apart
// from Cambridge's `metadata`, so that a board's changes never re-check or
// re-stamp Cambridge sources. A new board module (AP, Pearson, ...) registers
// its identification component here; catalogue.js stamps it on every
// identification of that board, and intake re-checks saved checks of sources
// not verified as Cambridge whenever any entry here changes.
import { IB_IDENTIFICATION_REVISION } from "./ib-identification.js";

export const boardIdentification = Object.freeze({
  IB: Object.freeze({ ib_metadata: IB_IDENTIFICATION_REVISION }),
});

// One value that changes whenever any board's identification revision does.
export const boardIdentificationStamp = JSON.stringify(boardIdentification);

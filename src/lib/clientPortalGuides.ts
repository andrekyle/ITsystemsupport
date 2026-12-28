export type PortalGuide = {
  id: string;
  title: string;
  group: string;
  tab: 'dashboard' | 'account' | 'cohort' | 'compliance' | 'documents' | 'regional' | 'map' | 'assistant';
  summary: string;
  steps: string[];
  note?: string;
  regional?: boolean;
  management?: boolean;
  assistant?: boolean;
};

export const CLIENT_PORTAL_GUIDES: PortalGuide[] = [
  { id: 'edit-register', title: 'Edit a register name and date', group: 'Documents and reports', tab: 'documents', management: true, summary: 'Rename a published register and record its attendance date.', steps: [
    'Open Evidence and reports and select Registers.',
    'Find the register and click Edit register. This action is available for documents you can manage.',
    'Change Register name and choose Register date. Leave the date blank to remove a previously saved date.',
    'Click Save details and wait for confirmation. Check the updated name and date in the register list.'
  ], note: 'The register date is the attendance date, not the upload date. Changing these details does not rename the original file or create attendance records on the dashboard.' },
  { id: 'team', title: 'Find a team member on the dashboard', group: 'Learners and progress', tab: 'dashboard', summary: 'Search the team by learner name or programme.', steps: [
    'Open Dashboard and find the Team section.',
    'Type a learner name or programme in Search by name or programme.',
    'Expand the matching qualification to see its members.',
    'Read the learner’s progress, or click the progress value to open the submission detail. Clear the search to show the team again.'
  ] },
  { id: 'dashboard', title: 'Understand your dashboard', group: 'Getting started', tab: 'dashboard', summary: 'Read the programme, attendance and progress overview.', steps: [
    'Open Dashboard in the sidebar.',
    'Review the learner and programme information and the available progress cards.',
    'Use Module overview to see completion across the assigned qualification.',
    'If information is missing, click Refresh. Ask your provider to publish or correct missing records.'
  ], note: 'The dashboard reflects recorded, published information. Missing records do not establish an absence or a failed assessment.' },
  { id: 'attendance', title: 'Check learner attendance', group: 'Learners and progress', tab: 'dashboard', summary: 'Choose a month and inspect the recorded registers.', steps: [
    'Open Dashboard and find Team attendance.',
    'Click Month and choose the month you want to review.',
    'Click the attendance percentage or the View absenteeism link to open the details.',
    'Review the available register dates and learner attendance, then close the details.'
  ], note: 'If no registers are recorded for the month, ask your provider to publish attendance data. A PDF in Registers is a document and does not itself populate dashboard attendance.' },
  { id: 'progress', title: 'Review learner progress', group: 'Learners and progress', tab: 'dashboard', summary: 'Inspect recorded progress and programme completion.', steps: [
    'Open Dashboard and review the progress overview.',
    'Click View submission status in Learner results to open the progress details.',
    'Review learners grouped by progress status and their recorded activity counts.',
    'Check Module overview for completion within the qualification. Contact your provider if a qualification or its records are missing.'
  ] },
  { id: 'cohort', title: 'Find a learner in your cohort', group: 'Learners and progress', tab: 'cohort', summary: 'View learner names, programmes, dates and status.', steps: [
    'Open Your cohort in the sidebar.',
    'Find the learner in the published learner table.',
    'Read their programme, programme dates and current status.',
    'Click the learner name to open their induction checklist. Close it when finished.'
  ] },
  { id: 'cohort-checklist', title: 'Mark an induction checklist', group: 'Learners and progress', tab: 'cohort', summary: 'Record Yes or No against a learner’s induction documents.', steps: [
    'Open Your cohort and click the learner name.',
    'Check the candidate name at the top of the Induction checklist.',
    'Mark the applicable Yes or No column for each document. The completion indicator updates as you mark items.',
    'Review the completion indicator and click Close.'
  ], note: 'These marks are held in the current page session and reset on reload. They do not upload files or save a permanent checklist record. Use Regional learner documents, where available, to manage the actual files.' },
  { id: 'find-document', title: 'Find and view a document', group: 'Documents and reports', tab: 'documents', summary: 'Search published evidence and open a document.', steps: [
    'Open Evidence and reports.',
    'Choose All or a document category, such as Registers, Reports or Programme.',
    'Type part of the title or filename into Find a document.',
    'Click the eye icon beside the document to open its viewer. Close the viewer when finished.'
  ], note: 'If nothing appears, clear the search and choose All. Only published documents available to your organisation appear here.' },
  { id: 'registers', title: 'Find attendance register PDFs', group: 'Documents and reports', tab: 'documents', summary: 'Open the Registers tab shown in Evidence and reports.', steps: [
    'Open Evidence and reports.',
    'Click Registers in the document categories.',
    'Use Find a document to search by title or filename if needed.',
    'Click the eye icon to view a register. If the list is empty, ask a document manager to publish the register to Registers.'
  ] },
  { id: 'reports', title: 'View monthly reports and programme documents', group: 'Documents and reports', tab: 'documents', summary: 'Find published reports and programme information.', steps: [
    'Open Evidence and reports and select Reports.',
    'Find the month or report you need. Awaiting upload means the provider has not supplied that report yet.',
    'Click the eye icon beside an available report to view it.',
    'Switch to Programme to find programme information and resources.'
  ] },
  { id: 'compliance', title: 'View B-BBEE compliance evidence', group: 'Documents and reports', tab: 'compliance', summary: 'Open certificates, affidavits and supporting documents.', steps: [
    'Open B-BBEE compliance in the sidebar.',
    'Review the published supporting documents.',
    'Click the eye icon beside the document you want to read.',
    'If the page says Awaiting provider documents, contact your provider to request the required evidence.'
  ] },
  { id: 'account', title: 'Update your name and phone number', group: 'Your account', tab: 'account', summary: 'Save changes to your personal information.', steps: [
    'Open My account and choose Account settings.',
    'Update First name, Last name and Phone number as needed.',
    'Click Save changes.',
    'Wait for the message confirming that your personal information has been saved.'
  ] },
  { id: 'photo', title: 'Change your account picture', group: 'Your account', tab: 'account', summary: 'Upload a profile photo from your device.', steps: [
    'Open My account.',
    'Click your account picture or its add icon.',
    'Choose a JPG, PNG or WebP image up to 10 MB.',
    'Wait for Account picture saved. The new picture will appear on your account.'
  ] },
  { id: 'account-access', title: 'Check your programme access', group: 'Your account', tab: 'account', summary: 'See the programmes and documents shared with your organisation.', steps: [
    'Open My account and review Overview.',
    'Choose Programme access to see the programmes published for your organisation.',
    'Choose Published documents to see the account’s document summary.',
    'If access is missing or incorrect, contact your programme administrator. Use Evidence and reports to open documents.'
  ] },
  { id: 'support', title: 'Contact the support team', group: 'Your account', tab: 'account', summary: 'Prepare a support email with details of the problem.', steps: [
    'Open My account and click Contact Support Team.',
    'Enter a Subject and describe the issue in Message. Include the relevant page and filename where possible.',
    'Optionally choose Attach file, then click Send message to open your email app.',
    'Review the email, manually add any selected attachment in your email app, and send it.'
  ], note: 'The portal prepares the email; it does not send it or attach the selected file automatically.' },
  { id: 'password', title: 'Reset your password or sign out', group: 'Your account', tab: 'account', summary: 'End your session or request a password reset link.', steps: [
    'Finish any uploads or changes and click Sign out in the portal header.',
    'To reset your password, enter your invited email address on the sign-in page and click Forgot password?',
    'Open the reset link in your email, enter a new password of at least 12 characters and click Save password.',
    'If you do not receive the email, check spam or ask your programme administrator to verify your account.'
  ], note: 'Signing out closes this guide. You can reopen How to after signing in.' },
  { id: 'regional-browse', title: 'Find regional learner documents', group: 'Regions and maps', tab: 'regional', regional: true, summary: 'Browse groups, regions and learner folders.', steps: [
    'Open Regional learner documents in the sidebar.',
    'Open a group and region, then choose a learner folder. Use the search field and Type filter to narrow the list.',
    'Use the page numbers or Rows per page control when the list spans multiple pages.',
    'Open a learner to see their document checklist. Use the folder trail to go back; use Documents to open files stored directly in a folder.'
  ] },
  { id: 'regional-view', title: 'View and download learner files', group: 'Documents and reports', tab: 'regional', regional: true, summary: 'Preview a file or download a learner’s documents.', steps: [
    'Open Regional learner documents and open the learner folder.',
    'Click a checklist file count to expand its files, or find the file under Documents or Unassigned documents.',
    'Click the filename or eye icon to preview it. Use Download to save the file to your device.',
    'To download everything in the open folder, click Download all (ZIP) in its header and wait for the archive to finish.'
  ], note: 'Some file formats cannot be previewed; download those files to open them with an appropriate app.' },
  { id: 'map', title: 'Find an operation on the map', group: 'Regions and maps', tab: 'map', regional: true, summary: 'Locate an operation and open its learner folders.', steps: [
    'Open Map in the sidebar.',
    'Choose a map marker or a location in the list below the map. Use search to narrow the operations.',
    'Read the location card for learner-folder and document counts. Map tabs offer different views of the available records.',
    'Click Open folders to browse the location, or All operations to reset the map view.'
  ] },
  { id: 'create-folder', title: 'Create a region or folder', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Add a named destination in the folder hierarchy.', steps: [
    'Open Regional learner documents and browse to the parent where the new item belongs.',
    'Open Folders and choose New folder. New region is also available at supported regional levels.',
    'Enter the name and click Create folder or Create region.',
    'Wait for confirmation, then open the new folder. To create a mapped location, use the guide Add a new map location.'
  ] },
  { id: 'upload', title: 'Upload documents to a folder', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Add files and choose their document category.', steps: [
    'Open Regional learner documents and open the learner or folder’s Documents view.',
    'Click Add files and choose the document Category.',
    'Click Choose files and select one or more files, up to 50 MB each. Remove any mistaken selection before uploading.',
    'Click Upload and wait for confirmation. Review Unassigned documents for any file that needs a checklist category.'
  ] },
  { id: 'upload-folders', title: 'Upload folders and review unmatched files', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Import folders while preserving their structure.', steps: [
    'Browse to the destination under Regional learner documents.',
    'Open Folders and choose Upload folder. Select the folders in the upload dialog and confirm the upload.',
    'Wait for the progress to finish. If an upload is interrupted, use the offered retry action for remaining files.',
    'Open the imported learner folders and review their checklists and unmatched files. Use Assign beside a file to correct its checklist category.'
  ], note: 'Checklist recognition checks the top half of page 1 of PDFs or images. It may leave files unmatched; review the result rather than assuming every category is correct.' },
  { id: 'checklist-upload', title: 'Upload directly to a checklist item', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Put a document under the correct learner checklist heading.', steps: [
    'Open the learner’s document checklist under Regional learner documents.',
    'Click the checklist item name, such as Identity Document or Bank confirmation letter.',
    'Choose the file or files for that item and wait for upload confirmation.',
    'Expand the item’s file count to check the uploaded files. Use Retry remaining files if an upload fails.'
  ] },
  { id: 'assign-checklist', title: 'Correct a file’s checklist category', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Assign an unmatched file or correct a mistaken category.', steps: [
    'Open the learner’s document checklist.',
    'Find the file under Unassigned documents, or expand the checklist item containing it.',
    'Click Assign beside the file and choose its correct checklist category. Choose Unassigned to remove a checklist assignment.',
    'Wait for the saved-assignment message and check the file under its new heading.'
  ] },
  { id: 'publish-register', title: 'Publish a document to Registers', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Make a register appear in Evidence and reports → Registers.', steps: [
    'Open the folder containing the register under Regional learner documents. Upload it first if needed.',
    'Find the register in Documents or expand its checklist file list.',
    'Click Publish to Registers beside the correct file and wait for the confirmation.',
    'Open Evidence and reports in the sidebar and select Registers. Find and view the published register.'
  ], note: 'This publishes the document for the client organisation. It does not read the PDF into dashboard attendance records.' },
  { id: 'move-file', title: 'Assign a document to a location', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Move a file to another region, folder or learner.', steps: [
    'Open the folder’s Documents view or learner checklist and find the file.',
    'Click Assign location beside the file.',
    'Type part of the destination name and choose a saved region, folder or learner from the list.',
    'Click Move here and wait for confirmation. Open the destination to check the file.'
  ] },
  { id: 'move-folders', title: 'Move learners or folders to another region', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Move a folder with all its contents, or move selected items together.', steps: [
    'Open the folder and click Move folder to region or Move learner to region. For multiple items, tick their checkboxes and click Move selected to region.',
    'In the move form, type the destination and choose it from the saved list.',
    'Click Move here and wait for the confirmation.',
    'Open the destination and check that the moved items and their contents are present.'
  ], note: 'A folder cannot move inside itself or its descendants. Select a parent folder only when moving its contents together; duplicate folder names at the destination must be resolved.' },
  { id: 'new-location', title: 'Add a new map location', group: 'Regions and maps', tab: 'regional', regional: true, management: true, summary: 'Find a place such as Sandton and create a mapped region.', steps: [
    'Select the folder or file you want to assign and open its move or Assign location form.',
    'Type the place name. If no saved destination matches, pause for the map lookup or click Find on map. Add the town, province and country if necessary.',
    'Choose the correct result, check its map preview, select Create region in and review New region name.',
    'Click Create region and move here. Wait for confirmation, then open Map to see the new location.'
  ], note: 'Places can share a name. Check the full location label and preview before saving.' },
  { id: 'remove-location', title: 'Remove an empty region', group: 'Regions and maps', tab: 'map', regional: true, management: true, summary: 'Remove a saved location without deleting learner documents.', steps: [
    'Move all learners, child folders and files from the region to another destination first.',
    'Open Map and select the location. You can also open the region in Regional learner documents.',
    'Click Remove location and review the location name in the confirmation.',
    'Click Confirm removal and wait for the success message. If the region is not empty, move the remaining items and retry.'
  ] },
  { id: 'delete', title: 'Delete selected files or folders', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Select items and carefully confirm permanent deletion.', steps: [
    'Open Regional learner documents and locate the items you intend to delete.',
    'Tick their checkboxes. Use Select page or Select all files only if you intend to include every displayed item.',
    'Click Delete selected and read the confirmation, including the counts of files and folders.',
    'Click Delete selected to confirm, or Cancel to keep the items. Wait for the result; if deletion stops partway, review what remains before retrying.'
  ], note: 'Deletion is permanent and includes the contents of selected folders. To change a location while keeping its documents, use Move instead.' },
  { id: 'clear-files', title: 'Clear checklist files or a folder’s contents', group: 'Manage documents', tab: 'regional', regional: true, management: true, summary: 'Remove files from a checklist item or clear a whole folder.', steps: [
    'For one checklist item, open the learner checklist and click its Clear (×) action.',
    'Read the file count and click Clear files to confirm, or Cancel to keep them.',
    'For an entire folder, use Folders → Delete all files to keep the folders, or Delete folder to remove the folder and its contents.',
    'Review the confirmation and counts carefully before confirming. Wait for the deletion result.'
  ], note: 'These actions permanently delete files. Removing a checklist category with Assign → Unassigned keeps the file instead.' },
  { id: 'assistant', title: 'Ask the AI Assistant for a report', group: 'Documents and reports', tab: 'assistant', assistant: true, summary: 'Ask about published records and print or save the answer.', steps: [
    'Open AI Assistant in the sidebar.',
    'Choose a suggested question or type a question about the published cohort and programme records.',
    'Click Send message and wait for the answer. Review it against the underlying records.',
    'Use Print / save report on an answer to open print options. Start a new chat with the plus button when needed.'
  ], note: 'The assistant is available to provider preview accounts. Its answers do not replace the published records.' },
  { id: 'missing-records', title: 'Resolve missing information or an error', group: 'Getting started', tab: 'dashboard', summary: 'Check filters, refresh the portal and get the right help.', steps: [
    'Check that you are signed in to the intended organisation and account.',
    'Clear any search text and category filters. Open the correct region or learner folder if you are browsing regional files.',
    'Finish any active upload, then click Refresh on the relevant page. Read any error or permission message.',
    'If records or controls are still missing, contact your provider or use My account → Contact Support Team. Include the task, page and error text.'
  ], note: 'Upload, move, publish and delete controls require document-management access. A How to guide does not change your permissions.' },
];

export function availablePortalGuides(regional: boolean, canManage: boolean, assistant: boolean) {
  return CLIENT_PORTAL_GUIDES.filter(guide => (!guide.regional || regional) && (!guide.management || canManage) && (!guide.assistant || assistant));
}

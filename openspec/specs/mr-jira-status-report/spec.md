# MR Jira Status Report Specification

## Purpose

Let DevDash users see the current Jira status of every issue identified in the branches and commit subjects of a GitLab merge request.

## Requirements

### Requirement: Generate a report from the DevDash popup
The browser extension dashboard and local web dashboard SHALL provide a **Jira Report** button that opens an in-page popup with a GitLab merge request URL field and a **Generate Report** action. The popup SHALL render the report as HTML using the dashboard's English or Persian interface. The operation SHALL use the configured GitLab and Jira connections and SHALL be read-only for both services.

#### Scenario: Open and generate the report
- **WHEN** a user opens **Jira Report** and submits a valid URL for a merge request on the configured GitLab instance
- **THEN** DevDash shows progress and displays the result inside the popup
- **AND** DevDash creates no GitLab comment and makes no changes to Jira issues

#### Scenario: Invalid or unsupported URL
- **WHEN** a user submits a malformed URL, a URL that does not identify a merge request, or a URL outside the configured GitLab instance
- **THEN** the popup shows a validation error and sends no report request to the upstream services

#### Scenario: Connection or commit retrieval failure
- **WHEN** a required service connection is missing or DevDash cannot retrieve the complete MR commit list
- **THEN** the popup explains the problem and allows another attempt
- **AND** the popup does not present the failure as an empty report

### Requirement: Identify issues from merged source branches and commit subjects
DevDash SHALL inspect the commits of the referenced merge request and collect each distinct `NEO-<number>` issue key found in source branch names recorded by merge commits or in the subjects of non-merge commits. Issue keys appearing only in destination branch names, commit bodies, or file changes SHALL be excluded.

#### Scenario: Multiple branches reference the same issue
- **WHEN** the MR contains merge commits for `feature/NEO-123-payment`, `hotfix/NEO-123-follow-up`, and `bugfix/NEO-456`
- **THEN** DevDash collects `NEO-123` and `NEO-456` once each

#### Scenario: A commit names the issue
- **WHEN** a branch named `feature/payment` contains a commit with the subject `Fix payment validation NEO-789`
- **THEN** DevDash collects `NEO-789`

#### Scenario: No matching issues
- **WHEN** neither a merged source branch nor a non-merge commit subject in the complete commit list has a matching key
- **THEN** the popup shows that no matching issues were found

### Requirement: Show the current status of every matched issue
DevDash SHALL request current Jira issue data when the report is generated. The report SHALL show one row per matched key, including a Jira link, the issue summary when available, and the current Jira status name. The report SHALL include issues regardless of their status.

#### Scenario: Issues have different workflow statuses
- **WHEN** the matched Jira issues have statuses of In Progress and Closed
- **THEN** the popup displays both rows with their respective Jira status names

#### Scenario: A Jira issue lookup fails
- **WHEN** Jira data cannot be retrieved for a matched key
- **THEN** DevDash keeps that key in the report with a **Status unavailable** indication
- **AND** it still displays issue details for keys that were retrieved successfully

#### Scenario: Regenerate after a Jira status change
- **WHEN** a user generates another report after a matched issue changes status in Jira
- **THEN** the popup shows the status returned by the new Jira lookup

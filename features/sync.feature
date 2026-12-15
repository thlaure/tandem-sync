Feature: Synchronize browser profiles without exposing browsing data
  Background:
    Given I connected my first browser to a new sync account

  @setup
  Scenario: First connection publishes one encrypted snapshot
    Then the private Gist has one encrypted device file and no readable credentials or URLs

  @authentication
  Scenario Outline: Reject invalid credentials without changing the existing account
    When another browser tries to connect with <problem>
    Then setup reports <reason> and leaves the Gist unchanged

    Examples:
      | problem              | reason                |
      | the wrong passphrase | a passphrase mismatch |
      | an expired token     | an authentication error |

  @recovery
  Scenario: Recover from an unavailable server
    When I synchronize during an outage
    Then the browser schedules a retry
    When the server recovers and I synchronize again
    Then sync succeeds and the retry is cleared

  @privacy
  Scenario: Private tabs and excluded URLs stay local
    Given I open a private tab and a regular tab matching an exclusion
    When I connect my second browser
    Then the second browser sees only the allowed tab from the first browser

  @tabs
  Scenario: Both devices can browse each other's tabs
    When I connect my second browser
    Then each browser can find the other browser's tab in the popup

  @bookmarks
  Scenario: Copying a bookmark twice creates only one local bookmark
    When I connect my second browser
    Then the remote bookmark is visible but has no local copy
    When I copy the bookmark twice
    Then there is exactly one local copy

  @devices
  Scenario: Disconnect a device without removing the other device
    When I connect my second browser
    And I disconnect my second browser
    Then only the first device remains in the Gist

  @backup
  Scenario: Restore preferences from a settings export
    When I export my settings and change my device name
    Then importing the export restores the name without exposing credentials

  @extensions
  Scenario: Find the corresponding extension in the destination store
    Given a Firefox inventory lists Dark Reader
    Then the popup offers its Chrome Web Store listing
    When Chrome reports the corresponding extension installed
    Then the popup no longer offers the installation

# Open source components

CourseQuest is built on Joplin and keeps the upstream open-source notices. This file summarizes the main components used by the mobile app; version numbers and complete transitive dependency information are in `package.json`, `yarn.lock`, and each package's own `LICENSE` files.

## Upstream project

| Component | License | Source |
| --- | --- | --- |
| Joplin (Android app and monorepo) | AGPL-3.0-or-later | https://github.com/laurent22/joplin |

See the root `LICENSE` and any per-directory license files for the exact terms that apply to each part of the repository.

## Mobile app libraries

The learning module uses libraries that are already part of Joplin Mobile, including:

| Component | License | Project |
| --- | --- | --- |
| React Native | MIT | https://github.com/facebook/react-native |
| Expo (including expo-audio) | MIT | https://github.com/expo/expo |
| react-native-paper | MIT | https://github.com/callstack/react-native-paper |
| react-native-safe-area-context | MIT | https://github.com/th3rdwave/react-native-safe-area-context |
| react-native-svg | MIT | https://github.com/software-mansion/react-native-svg |
| react-native-image-picker | MIT | https://github.com/react-native-image-picker/react-native-image-picker |
| @react-native-documents/picker | MIT | https://github.com/react-native-documents/document-picker |
| @dr.pogodin/react-native-fs | MIT | https://github.com/birdofpreyru/react-native-fs |
| @react-native-community/netinfo | MIT | https://github.com/react-native-netinfo/react-native-netinfo |

These components are used as unmodified dependencies. Their copyright and license notices are provided by their respective packages and remain in effect.

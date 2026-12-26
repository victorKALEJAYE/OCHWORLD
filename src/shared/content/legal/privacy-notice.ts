import type { LegalDocumentText } from "./types";

/**
 * The owner's text, word for word (Word file, 26 Dec 2026). Change it only when
 * the owner sends new wording, and update `updated` then. Differences from the
 * file: a stray "QAZ" is removed from 3.1. A detail left blank ("") in
 * the file isn't shown until the owner gives it.
 */
export const PRIVACY_NOTICE: LegalDocumentText = {
  title: "OCHWORLD Privacy Notice",
  updated: "26 December 2026",
  sections: [
    {
      title: "1. ABOUT THIS PRIVACY NOTICE",
      blocks: [
        { p: "1.1. This Privacy Notice explains how OCHWORLD (\"OCHWORLD\", \"we\", \"us\" or \"our\") collects, receives, uses, stores, discloses and protects personal information when you access or use our website, mobile application, digital platforms and related services (collectively referred to as the \"Platform\")." },
        { p: "1.2. We recognise that privacy and the protection of personal information are important to our users. This Notice is intended to explain the types of personal information we process, why we process it, the circumstances in which it may be shared, how long we retain it and the rights available to you." },
        { p: "1.3. This Notice applies to individuals who use or interact with OCHWORLD, including property buyers, sellers, landlords, tenants, prospective tenants, property owners, agents, property managers, short-let guests, legal service users, mortgage applicants, business partners and other visitors to our Platform." },
        { p: "1.4. By using our Platform or providing personal information to us, you acknowledge that you have been informed of the practices described in this Notice. Where your consent is required as a lawful basis for a particular processing activity, we will request it separately and in an appropriate manner." },
        { p: "1.5. This Notice should be read together with our General Terms and Conditions and any applicable service-specific agreements or policies." },
      ],
    },
    {
      title: "2. WHO WE ARE",
      blocks: [
        { p: "2.1. OCHWORLD is a digital property marketplace established to facilitate property discovery, buying, selling, renting, short-let accommodation, property management and access to professional property-related services." },
        { p: "2.2. Through our Platform, users may access property listings, submit property information, request inspections, communicate with property owners and agents, obtain legal and due diligence services, access property management support and make enquiries concerning mortgage or property financing opportunities." },
        { p: "2.3. In providing these services, OCHWORLD may work with employees, trained and authorised agents, property owners, landlords, developers, property managers, legal practitioners, financial institutions, payment service providers and other professional service providers." },
        { p: "2.4. For the purposes of applicable data protection laws, OCHWORLD may act as a data controller in respect of personal information processed for its own business operations. Depending on the nature of a particular service or arrangement, OCHWORLD may also process information on behalf of another party or share responsibility for particular processing activities as permitted by law." },
      ],
    },
    {
      title: "3. PERSONAL INFORMATION WE COLLECT",
      blocks: [
        { p: "3.1. The personal information we collect depends on the nature of your relationship with OCHWORLD, the services you request and how you interact with the Platform." },
        { p: "3.2. The categories of personal information we may collect include:" },
        { sub: "A. Identification and Contact Information" },
        {
          list: "bullet",
          items: [
            { text: "Full name" },
            { text: "Residential or business address" },
            { text: "Telephone number" },
            { text: "Email address" },
            { text: "Date of birth, where required" },
            { text: "Government-issued identification details, where necessary" },
            { text: "Other information reasonably required to verify your identity" },
          ],
        },
        { sub: "B. Account and Registration Information" },
        {
          list: "bullet",
          items: [
            { text: "Username and account details" },
            { text: "Login credentials and authentication information" },
            { text: "Account preferences" },
            { text: "Registration history" },
            { text: "Communications relating to your account." },
          ],
        },
        { sub: "C. Property and Transaction Information" },
        {
          list: "bullet",
          items: [
            { text: "Property addresses and locations" },
            { text: "Property ownership and title documents" },
            { text: "Survey plans and building approval documents" },
            { text: "Deeds of Assignment, Certificates of Occupancy and other title-related documents" },
            { text: "Information concerning a seller's or landlord's authority to deal with a property" },
            { text: "Property descriptions, photographs and videos" },
            { text: "Purchase prices, rental prices and proposed payment arrangements" },
            { text: "Property inspection and viewing requests" },
            { text: "Transaction records and correspondence" },
            { text: "Other information relevant to a property transaction." },
          ],
        },
        { sub: "D. Tenancy and Short-Let Information" },
        {
          list: "letter",
          items: [
            { text: "Prospective tenant or guest details" },
            { text: "Preferred property location and accommodation requirements" },
            { text: "Proposed tenancy or booking dates" },
            { text: "Tenancy agreements and related documents" },
            { text: "Rental history and payment information, where applicable" },
            { text: "Information relating to caution deposits, service charges and other tenancy obligations" },
            { text: "Communications concerning bookings, renewals, cancellations and occupancy." },
          ],
        },
        { sub: "E. Financial and Payment Information" },
        {
          list: "bullet",
          items: [
            { text: "Payment confirmations and transaction references" },
            { text: "Billing information" },
            { text: "Bank account details where required for an authorised transaction" },
            { text: "Information concerning service fees, deposits and commissions" },
            { text: "Mortgage or property financing enquiries" },
            { text: "Other financial information necessary to facilitate a requested service." },
          ],
        },
        { p: "Where payment processing is undertaken by a third-party payment provider, that provider may separately collect and process payment card or other sensitive payment credentials in accordance with its own privacy notice and applicable requirements." },
        { sub: "F. Legal and Professional Service Information" },
        { p: "Where you request legal consultation, due diligence, title verification, documentation or other professional services, we may collect information reasonably necessary to facilitate the service, including:" },
        {
          list: "bullet",
          items: [
            { text: "Identification documents" },
            { text: "Property title and transaction documents" },
            { text: "Agreements and correspondence" },
            { text: "Information concerning ownership, disputes or claims" },
            { text: "Instructions and enquiries submitted for legal assistance" },
            { text: "Other information required by the relevant legal practitioner or professional service provider." },
          ],
        },
        { p: "Information shared directly with an independent legal practitioner may be subject to that practitioner's separate professional and confidentiality obligations." },
        { sub: "G. Agent and Business Partner Information" },
        { p: "Where you apply to become an OCHWORLD agent, employee, contractor or business partner, we may collect identification details, contact information, professional qualifications, employment or business history, training records and other relevant information." },
        { sub: "H. Technical and Usage Information" },
        { p: "When you access our Platform, we may automatically collect certain technical information, including:" },
        {
          list: "bullet",
          items: [
            { text: "Internet Protocol (IP) address" },
            { text: "Device type and operating system" },
            { text: "Browser type and version" },
            { text: "Device identifiers" },
            { text: "Date and time of access" },
            { text: "Pages visited and features used;" },
            { text: "Search activity and interaction with property listings" },
            { text: "Approximate location information where enabled" },
            { text: "Cookies and similar tracking information, subject to applicable law and your preferences." },
          ],
        },
      ],
    },
    {
      title: "4. HOW WE COLLECT YOUR PERSONAL INFORMATION",
      blocks: [
        { p: "4.1. We may collect personal information through different means, including:" },
        {
          list: "letter",
          items: [
            { text: "Directly from you when you register an account, submit a property listing, make an enquiry, request a viewing or use any of our services" },
            { text: "Through forms, emails, telephone calls, messages, customer support channels and other communications with OCHWORLD" },
            { text: "Through our authorised employees, agents and representatives when assisting you with property transactions or other services" },
            { text: "From property owners, landlords, developers, agents and other persons who submit property information or documents in connection with a listing or transaction" },
            { text: "From legal practitioners, property managers, financial institutions, payment providers and other professional service providers where necessary for a requested service" },
            { text: "Through cookies, analytics tools and other technologies used on our website and mobile application" },
            { text: "From publicly accessible records, relevant government agencies, land registries and other lawful sources where necessary for property verification or related services." },
          ],
        },
        { p: "4.2. Where personal information is obtained from another person or source, we shall process such information in accordance with applicable data protection requirements." },
      ],
    },
    {
      title: "5. HOW WE USE YOUR PERSONAL INFORMATION",
      blocks: [
        { p: "5.1. We process personal information for specific and legitimate business purposes, including:" },
        { sub: "A. Account Administration" },
        {
          list: "bullet",
          items: [
            { text: "Creating and managing user accounts" },
            { text: "Verifying user identities where necessary" },
            { text: "Maintaining account security" },
            { text: "Providing customer support" },
            { text: "Communicating important account-related information." },
          ],
        },
        { sub: "B. Property Marketplace Services" },
        {
          list: "bullet",
          items: [
            { text: "Publishing and managing authorised property listings" },
            { text: "Connecting buyers with sellers and tenants with landlords" },
            { text: "Facilitating property enquiries and inspections" },
            { text: "Coordinating property viewings through authorised agents" },
            { text: "Communicating property availability, prices and other relevant information" },
            { text: "Facilitating property transactions." },
          ],
        },
        { sub: "C. Property Verification and Due Diligence" },
        {
          list: "bullet",
          items: [
            { text: "Reviewing property documents" },
            { text: "Verifying ownership or authority to sell or let" },
            { text: "Conducting relevant title searches and other verification checks" },
            { text: "Arranging property inspections" },
            { text: "Identifying potential discrepancies or concerns" },
            { text: "Preparing or facilitating the preparation of due diligence reports." },
          ],
        },
        { sub: "D. Legal Services" },
        {
          list: "bullet",
          items: [
            { text: "Facilitating legal consultations" },
            { text: "Coordinating the review and preparation of property agreements" },
            { text: "Facilitating title documentation and C of O processing assistance" },
            { text: "Providing information to relevant legal practitioners where necessary" },
            { text: "Managing requests for other property-related legal services" },
          ],
        },
        { sub: "E. Rentals and Short-Let Services" },
        {
          list: "bullet",
          items: [
            { text: "Processing rental and short-let enquiries" },
            { text: "Coordinating bookings and property inspections" },
            { text: "Facilitating tenancy agreement reviews" },
            { text: "Communicating rental terms and conditions" },
            { text: "Coordinating tenant and guest support" },
            { text: "Managing relevant booking and occupancy records." },
          ],
        },
        { sub: "F. Property Management" },
        {
          list: "bullet",
          items: [
            { text: "Administering property management arrangements" },
            { text: "Coordinating communication between owners and tenants" },
            { text: "Managing maintenance requests and property inspections" },
            { text: "Facilitating rent administration where authorised" },
            { text: "Maintaining relevant property management records" },
            { text: "Providing reports and updates to property owners" },
          ],
        },
        { sub: "G. Mortgage and Financing Facilitation" },
        {
          list: "bullet",
          items: [
            { text: "Receiving mortgage and financing enquiries" },
            { text: "Assessing the information necessary to facilitate a financing request" },
            { text: "Sharing relevant information with participating financial institutions or financing partners where authorised or otherwise lawfully permitted" },
            { text: "Coordinating communication concerning financing applications" },
          ],
        },
        { p: "Any actual credit assessment, lending decision or financing approval shall be undertaken by the relevant financial institution or authorised financing provider." },
        { sub: "H. Security, Compliance and Fraud Prevention" },
        {
          list: "bullet",
          items: [
            { text: "Detecting and preventing fraudulent property listings" },
            { text: "Investigating suspected unauthorised transactions" },
            { text: "Protecting the security of user accounts and the Platform" },
            { text: "Maintaining records necessary for legal compliance" },
            { text: "Responding to lawful requests from competent authorities." },
          ],
        },
        { sub: "I. Marketing and Service Improvement" },
        {
          list: "bullet",
          items: [
            { text: "Informing users about new properties and services" },
            { text: "Sending promotional communications where permitted by law" },
            { text: "Understanding user preferences" },
            { text: "Analysing Platform performance" },
            { text: "Improving our services and user experience" },
            { text: "Conducting surveys and customer satisfaction exercises." },
          ],
        },
        { p: "Where consent is required for direct marketing or optional promotional activities, we will obtain it separately. You may opt out of such communications at any time." },
      ],
    },
    {
      title: "6. LEGAL BASIS FOR PROCESSING PERSONAL INFORMATION",
      blocks: [
        { p: "6.1. OCHWORLD shall process personal information only where there is a lawful basis for doing so under applicable data protection laws, including the Nigeria Data Protection Act 2023." },
        { p: "6.2. Depending on the nature and purpose of the processing, the applicable lawful basis may include:" },
        {
          list: "letter",
          items: [
            { text: "Consent: Where you have freely and specifically consented to the processing of your personal information for a particular purpose, such as optional marketing communications or certain non-essential cookies." },
            { text: "Contractual Necessity: Where processing is necessary to provide a service you have requested, manage your account, facilitate a property transaction or take steps towards entering into an agreement with you." },
            { text: "Legal Obligation: Where processing is necessary to comply with applicable laws, regulations, court orders or other lawful obligations." },
            { text: "Legitimate Interests: Where processing is necessary for legitimate business interests, such as preventing fraud, maintaining Platform security, improving services and managing business operations, provided that such interests do not override your fundamental rights and freedoms." },
            { text: "Vital Interests or Other Lawful Grounds: Where processing is necessary to protect vital interests or where another lawful basis recognised by applicable law applies." },
          ],
        },
        { p: "6.3. Where processing is based on consent, you may withdraw your consent at any time. Such withdrawal shall not affect the lawfulness of processing carried out before the withdrawal." },
        { p: "6.4. We shall not treat your silence, inactivity or failure to object as consent where affirmative consent is required by law." },
      ],
    },
    {
      title: "7. DISCLOSURE AND SHARING OF PERSONAL INFORMATION",
      blocks: [
        { p: "7.1. OCHWORLD does not disclose personal information indiscriminately. We may share relevant information with third parties where necessary for the provision of our services, the fulfilment of a transaction, compliance with legal obligations or another lawful purpose." },
        { p: "7.2. The categories of persons or organisations with whom we may share personal information include:" },
        {
          list: "letter",
          items: [
            { text: "OCHWORLD Employees and Authorised Agents", more: ["We may share relevant information with employees, trained agents and authorised representatives who require access to it to perform their assigned duties, coordinate property viewings, facilitate transactions or provide customer support."] },
            { text: "Property Owners, Landlords and Listing Agencies", more: ["Where you make an enquiry or request a property inspection, we may share the information reasonably necessary to respond to your enquiry or arrange the viewing.", "For example, where you request a property visit, your contact details and relevant appointment information may be shared with the appropriate OCHWORLD personnel. The listing agency or property representative may receive your preferred inspection date and time and other information reasonably necessary to coordinate the visit."] },
            { text: "Legal Practitioners and Professional Service Providers", more: ["Where you request legal services, due diligence, documentation or other professional assistance, relevant information may be shared with the lawyer, law firm, surveyor, valuer or other professional engaged to provide the service."] },
            { text: "Financial Institutions and Financing Partners", more: ["Where you request mortgage or financing assistance, relevant information may be shared with the relevant financial institution or financing partner to facilitate your application, subject to the applicable lawful basis and any required consent."] },
            { text: "Payment and Technology Service Providers", more: ["We may share relevant information with payment processors, hosting providers, software providers, analytics providers, communication service providers and other technology partners who support the operation of our Platform."] },
            { text: "Government Agencies and Regulatory Authorities", more: ["We may disclose personal information where required by law, court order, regulatory obligation or a lawful request from a competent authority."] },
            { text: "Business Transfers and Corporate Transactions", more: ["Where OCHWORLD undergoes a merger, restructuring, acquisition or transfer of business, relevant personal information may be disclosed as necessary for the transaction, subject to applicable data protection requirements."] },
          ],
        },
        { p: "7.3. Where we engage third-party service providers to process personal information on our behalf, we shall take appropriate steps to ensure that such providers are subject to suitable confidentiality, security and data protection obligations." },
        { p: "7.4. Where a third party receives personal information as an independent service provider or professional, that third party may process the information in accordance with its own legal obligations and applicable privacy notice." },
      ],
    },
    {
      title: "8. COOKIES AND SIMILAR TECHNOLOGIES",
      blocks: [
        { p: "8.1. Our website and mobile application may use cookies and similar technologies to improve functionality, remember user preferences, analyse Platform usage and enhance the browsing experience." },
        { p: "8.2. Cookies are small data files stored on your device when you visit a website or use certain digital services." },
        { p: "8.3. Depending on the technologies implemented, cookies may be used for:" },
        {
          list: "letter",
          items: [
            { text: "Essential Platform functionality and security" },
            { text: "Remembering login sessions and user preferences" },
            { text: "Understanding how users navigate and interact with the Platform" },
            { text: "Measuring the effectiveness of our services and advertisements" },
            { text: "Providing relevant content and promotional information." },
          ],
        },
        { p: "8.4. Where required by law, we shall obtain your consent before placing or using non-essential cookies or similar tracking technologies." },
        { p: "8.5. You may manage cookie preferences through available Platform settings or your browser or device settings. Disabling certain cookies may affect the functionality of some Platform features." },
      ],
    },
    {
      title: "9. DATA RETENTION",
      blocks: [
        { p: "9.1. OCHWORLD shall retain personal information only for as long as reasonably necessary to fulfil the purposes for which it was collected or processed, unless a longer retention period is required or permitted by applicable law." },
        { p: "9.2. The period for which information is retained may depend on:" },
        {
          list: "letter",
          items: [
            { text: "The nature of the information" },
            { text: "The purpose for which it was collected" },
            { text: "The duration of your relationship with OCHWORLD" },
            { text: "The completion of a property transaction or service" },
            { text: "Applicable legal, regulatory, accounting or reporting obligations" },
            { text: "The need to establish, exercise or defend legal claims" },
          ],
        },
        { p: "9.3. Where personal information is no longer required for its original purpose and there is no other lawful basis for retaining it, we shall take appropriate steps to securely delete, anonymise or otherwise dispose of the information." },
        { p: "9.4. Certain information may be retained after an account is closed where necessary to comply with legal obligations, resolve disputes, prevent fraud or protect the legitimate interests of OCHWORLD and other affected parties." },
      ],
    },
    {
      title: "10. DATA SECURITY AND PROTECTION",
      blocks: [
        { p: "10.1. OCHWORLD recognises its responsibility to protect personal information against unauthorised access, disclosure, alteration, loss, misuse or destruction." },
        { p: "10.2. We shall implement appropriate technical and organisational measures designed to protect personal information, having regard to the nature of the information, the risks involved and applicable legal requirements." },
        { p: "10.3. Such measures may include:" },
        {
          list: "letter",
          items: [
            { text: "Access controls and user authentication" },
            { text: "Restricted access to personal information based on authorised duties" },
            { text: "Confidentiality obligations for employees and authorised representatives" },
            { text: "Appropriate data storage and security procedures" },
            { text: "Security monitoring and incident response measures" },
            { text: "Periodic review of relevant security practices" },
          ],
        },
        { p: "10.4. Although we take reasonable steps to protect personal information, no electronic system, website, application or method of transmission over the internet can be guaranteed to be completely secure." },
        { p: "10.5. Where a personal data breach occurs, OCHWORLD shall take appropriate steps to investigate, contain and address the incident and make any notifications required by applicable law." },
      ],
    },
    {
      title: "11. INTERNATIONAL TRANSFERS OF PERSONAL INFORMATION",
      blocks: [
        { p: "11.1. OCHWORLD may use technology providers, hosting services, software platforms or other service providers whose systems or operations are located outside Nigeria." },
        { p: "11.2. Where personal information is transferred or accessed outside Nigeria, OCHWORLD shall ensure that the transfer complies with applicable data protection laws and that appropriate safeguards are in place." },
        { p: "11.3. Such safeguards may include an applicable adequacy mechanism, contractual protections or another lawful transfer mechanism recognised under applicable law." },
        { p: "11.4. Where required, further information concerning relevant international transfers and safeguards may be obtained by contacting OCHWORLD through its designated privacy contact." },
      ],
    },
    {
      title: "12. YOUR DATA PROTECTION RIGHTS",
      blocks: [
        { p: "12.1. Subject to applicable law and any lawful limitations, you may exercise the following rights in relation to your personal information:" },
        {
          list: "letter",
          items: [
            { text: "Right to Information: To be informed about the collection and processing of your personal information." },
            { text: "Right of Access: To request confirmation as to whether we process your personal information and obtain access to relevant information." },
            { text: "Right to Rectification: To request correction of inaccurate, incomplete, misleading or outdated personal information." },
            { text: "Right to Erasure: To request the deletion of your personal information where the law permits." },
            { text: "Right to Restriction: To request that the processing of your personal information be restricted in circumstances recognised by law." },
            { text: "Right to Data Portability: To request a copy of certain personal information in a commonly used electronic format where the statutory conditions apply." },
            { text: "Right to Object: To object to certain forms of processing, including processing for direct marketing." },
            { text: "Right to Withdraw Consent: To withdraw consent where processing is based on consent." },
            { text: "Right to Lodge a Complaint: To lodge a complaint with the Nigeria Data Protection Commission where you believe your data protection rights have been violated." },
          ],
        },
        { p: "12.2. To exercise any of these rights, you may contact OCHWORLD through the privacy contact details provided in this Notice." },
        { p: "12.3. We may request reasonable information to verify your identity before responding to a request." },
        { p: "12.4. We shall respond to valid requests within the time prescribed by applicable law. Certain requests may be refused or restricted where a lawful exemption or other legitimate ground applies." },
        { p: "12.5. Where we cannot fully comply with a request, we shall, where required, explain the reasons for our decision." },
      ],
    },
    {
      title: "13. CHILDREN'S PRIVACY",
      blocks: [
        { p: "13.1. OCHWORLD's Platform and services are not intentionally directed at children under the age of eighteen (18)." },
        { p: "13.2. We do not knowingly collect personal information directly from children for account registration or independent use of the Platform without the necessary lawful authority and safeguards." },
        { p: "13.3. Where we become aware that personal information has been collected from a child in circumstances that are inconsistent with applicable law, we shall take appropriate steps to address the matter." },
      ],
    },
    {
      title: "14. THIRD-PARTY WEBSITES AND SERVICES",
      blocks: [
        { p: "14.1. Our Platform may contain links to third-party websites, applications, payment services, financial institutions or other external platforms." },
        { p: "14.2. Such third-party services may operate under their own privacy policies and data protection practices." },
        { p: "14.3. OCHWORLD does not control the privacy practices of independent third-party websites or services and encourages users to review their privacy notices before providing personal information to them." },
        { p: "14.4. The inclusion of a link or reference to a third-party service does not necessarily constitute an endorsement of that service or its privacy practices." },
      ],
    },
    {
      title: "15. MARKETING COMMUNICATIONS",
      blocks: [
        { p: "15.1. OCHWORLD may send information concerning available properties, new services, promotions, updates and other relevant business communications." },
        { p: "15.2. Where required by applicable law, we shall obtain your consent before sending direct marketing communications through email, SMS, telephone calls or other communication channels." },
        { p: "15.3. You may withdraw your consent or opt out of promotional communications at any time by using the unsubscribe facility where available or contacting us through our designated communication channels." },
        { p: "15.4. Opting out of promotional communications shall not prevent us from sending essential service-related notices, transaction updates, security alerts or other communications necessary for the operation of your account or provision of requested services." },
      ],
    },
    {
      title: "16. AUTOMATED DECISION-MAKING AND PROFILING",
      blocks: [
        { p: "16.1. OCHWORLD may use analytics, search tools, recommendation systems or similar technologies to improve property discovery, understand user preferences and personalise aspects of the Platform." },
        { p: "16.2. Where automated decision-making or profiling is implemented in a manner that produces legal effects or similarly significant consequences for users, OCHWORLD shall provide the information and safeguards required by applicable data protection law." },
        { p: "16.3. Where applicable, users shall have the right to object to or challenge such decisions in accordance with the law." },
        { p: "16.4. Unless expressly disclosed, OCHWORLD does not represent that property recommendations, search rankings or listing suggestions amount to an automated decision on a user's legal rights or eligibility for a financial product." },
      ],
    },
    {
      title: "17. CHANGES TO THIS PRIVACY NOTICE",
      blocks: [
        { p: "17.1. OCHWORLD may update or revise this Privacy Notice from time to time to reflect changes in its services, business operations, technology, data processing practices or applicable legal requirements." },
        { p: "17.2. Where material changes are made, we shall take reasonable steps to notify users through the Platform, email or other appropriate communication channels." },
        { p: "17.3. The updated Notice shall be published on the Platform together with its revised effective date." },
        { p: "17.4. Users are encouraged to review this Notice periodically to remain informed about how their personal information is processed." },
      ],
    },
    {
      title: "18. CONTACT US AND PRIVACY COMPLAINTS",
      blocks: [
        { p: "18.1. If you have questions, concerns, complaints or requests relating to the collection, use, disclosure or protection of your personal information, you may contact OCHWORLD through the following channels:" },
        {
          details: [
            ["Company Name", "OCHWORLD NIG LIMITED"],
            ["Privacy Contact / Data Protection Officer", "08169198384"],
            ["Email Address", ""],
            ["Telephone", ""],
            ["Registered Office", ""],
            ["Website", ""],
          ],
        },
        { p: "18.2. We shall take reasonable steps to review and respond to privacy-related enquiries and complaints within the time prescribed by applicable law." },
        { p: "18.3. Where you are dissatisfied with our handling of your personal information or believe that your data protection rights have been violated, you may lodge a complaint with the Nigeria Data Protection Commission through its official channels." },
      ],
    },
    {
      title: "19. GOVERNING LAW",
      blocks: [
        { p: "19.1. This Privacy Notice shall be interpreted in accordance with the laws of the Federal Republic of Nigeria, including the Nigeria Data Protection Act 2023 and applicable regulations, guidelines and directives issued by the Nigeria Data Protection Commission." },
        { p: "19.2. Nothing in this Notice shall be construed as limiting any right or protection available to a data subject under applicable data protection laws." },
      ],
    },
  ],
};

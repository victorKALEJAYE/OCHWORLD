import type { LegalDocumentText } from "./types";

/**
 * The owner's text, word for word (Word file, 26 Dec 2026). Change it only when
 * the owner sends new wording, and update `updated` then. Differences from the
 * file: the first item of 12.1 is lettered like the rest. A detail left blank ("") in
 * the file isn't shown until the owner gives it.
 */
export const TERMS: LegalDocumentText = {
  title: "General Terms and Conditions of Use of The Marketplace",
  subtitle: "Applicable to Buyers, Sellers, Landlords, Tenants, Agents, Property Owners and Other Users",
  updated: "26 December 2026",
  sections: [
    {
      title: "1. Introduction",
      blocks: [
        { p: "1.1. OCHWORLD (hereinafter referred to as \"OCHWORLD\", \"the Company\", \"we\", \"us\" or \"our\") operates a digital property marketplace comprising a website and mobile application (collectively referred to as the \"Platform\") designed to facilitate the discovery, marketing, purchase, sale, rental, letting and management of properties, short-let accommodation and other real estate-related services." },
        { p: "1.2. Through the Platform, users may access property listings, connect with property owners, landlords, buyers, tenants, agents and other relevant service providers, and obtain access to professional services including property due diligence, legal consultation, title verification, property documentation, assistance with processing Certificates of Occupancy, property management and mortgage or property financing facilitation." },
        { p: "1.3. These General Terms and Conditions (\"Terms\") govern access to and use of the Platform and the services made available through it. They establish the rights, responsibilities and obligations of OCHWORLD and its users." },
        { p: "1.4. By accessing, registering on or using the Platform, you acknowledge that you have read, understood and agreed to be bound by these Terms, together with any additional policies, guidelines, service agreements or terms applicable to particular services offered through the Platform." },
        { p: "1.5. Where you do not agree with these Terms, you must discontinue your use of the Platform and refrain from accessing or using its services." },
        { p: "1.6. Where the Platform is accessed or used on behalf of a company, organisation or another legal entity, the individual accepting these Terms represents that they have the necessary authority to bind that entity to these Terms." },
        { p: "1.7. These Terms shall be read together with any applicable property listing agreement, property management agreement, tenancy agreement, short-let booking terms, legal service engagement, mortgage or financing agreement, and other specific contractual arrangements entered into in connection with services offered through OCHWORLD." },
      ],
    },
    {
      title: "2. Registration and Account",
      blocks: [
        { p: "2.1. Certain features and services on the Platform may require users to create an account by providing accurate and complete information as may be requested by OCHWORLD." },
        { p: "2.2. By registering an account, you represent and warrant that:" },
        {
          list: "letter",
          items: [
            { text: "You are at least eighteen (18) years of age or otherwise legally capable of entering into a binding agreement under applicable law" },
            { text: "All information supplied during registration is accurate, current and complete" },
            { text: "You will update your account information whenever necessary to ensure that it remains accurate and current" },
            { text: "You will not create an account using another person's identity or information without lawful authority." },
          ],
        },
        { p: "2.3. You are responsible for maintaining the confidentiality of your login credentials and for all activities conducted through your account." },
        { p: "2.4. You shall notify OCHWORLD promptly if you become aware of any unauthorised access to your account, loss of login credentials or any suspected compromise of your account security." },
        { p: "2.5. You shall not transfer, sell, assign or otherwise permit another person to use your account without the prior written consent of OCHWORLD." },
        { p: "2.6. OCHWORLD reserves the right to verify information supplied by users, request additional identification or supporting documentation, restrict access to accounts, suspend accounts or terminate accounts where there are reasonable grounds to suspect false information, fraudulent activity, misuse of the Platform or breach of these Terms." },
        { p: "2.7. OCHWORLD may refuse registration or suspend or terminate an account where necessary to protect the integrity, security and proper functioning of the Platform or to comply with applicable laws and regulations." },
        { p: "2.8. A user may request the closure of their account by contacting OCHWORLD through its designated communication channels, subject to the settlement of outstanding obligations and any information that OCHWORLD is legally required or permitted to retain." },
      ],
    },
    {
      title: "3. Terms and Conditions of Sale",
      blocks: [
        { p: "3.1. OCHWORLD provides a digital marketplace through which property owners, developers, landlords and authorised representatives may advertise properties for sale or rent and through which prospective buyers and tenants may discover and enquire about available properties." },
        { p: "3.2. Unless OCHWORLD is expressly identified as the property owner, seller, landlord or contracting party in a particular transaction, OCHWORLD acts as a marketplace operator and facilitator and does not, merely by publishing a property listing, become the owner or seller of the property." },
        { p: "3.3. A contract for the sale or purchase of a property shall arise between the relevant buyer and seller upon the execution of the applicable sale agreement or other legally binding transaction documents, subject to applicable law." },
        { p: "3.4. Users acknowledge that the purchase price, payment arrangements, completion requirements, possession, transfer of title, allocation and other transaction-specific obligations shall be governed by the relevant agreement between the parties." },
        { p: "3.5. OCHWORLD may facilitate communication, property inspections, negotiations, documentation and other transaction-related processes through its employees, authorised representatives or trained agents." },
        { p: "3.6. Where OCHWORLD provides an agent or representative to facilitate a transaction, such agent shall act within the authority granted by OCHWORLD and shall not make representations, offer discounts, vary transaction terms, receive funds or bind OCHWORLD or the property owner beyond the scope of that authority." },
        { p: "3.7. Buyers are encouraged to undertake appropriate independent legal and property investigations before making payments or executing transaction documents. The scope of any verification already conducted by OCHWORLD shall be communicated in accordance with its applicable due diligence procedures." },
        { p: "3.8. Unless expressly agreed otherwise in writing, OCHWORLD shall not be deemed to guarantee the completion of a transaction, the future value of a property, the financial position of a seller or the commercial outcome of a property investment." },
        { p: "3.9. Nothing in this section shall exclude any obligation expressly undertaken by OCHWORLD under a separate agreement or any liability that cannot lawfully be excluded." },
      ],
    },
    {
      title: "4. Payments",
      blocks: [
        { p: "4.1. Users shall make payments for services and transactions facilitated through OCHWORLD in accordance with the applicable payment instructions, invoices, service agreements or transaction documents." },
        { p: "4.2. Payments may relate to property purchase prices, rental payments, short-let bookings, agency fees, property management charges, legal service fees, inspection fees, documentation charges, mortgage-related services or other applicable fees." },
        { p: "4.3. Unless expressly authorised by OCHWORLD in writing, users shall not make payments to the personal accounts of OCHWORLD employees, agents or representatives." },
        { p: "4.4. Where OCHWORLD receives or facilitates the receipt of payments on behalf of a property owner or service provider, the capacity in which it receives such payment, the applicable charges and the conditions for disbursement shall be communicated to the relevant parties." },
        { p: "4.5. Users shall be responsible for confirming the accuracy of payment details before making any transfer or other payment." },
        { p: "4.6. OCHWORLD shall not be responsible for losses arising from payments made to unauthorised accounts or persons, except to the extent that such loss results from an act or omission for which OCHWORLD is legally responsible." },
        { p: "4.7. Refunds, cancellations, forfeitures, deposits and other payment-related matters shall be governed by the applicable transaction agreement, service terms and relevant laws." },
        { p: "4.8. Where a payment is made in connection with mortgage or financing arrangements, the applicable financing institution's terms, eligibility requirements, repayment obligations, interest rates, security requirements and other conditions shall govern the financing relationship." },
      ],
    },
    {
      title: "5. Rules Governing Every Property",
      blocks: [
        { p: "5.1. Every property listed on OCHWORLD must be genuine, identifiable and supported by information and documentation reasonably sufficient to establish the authority of the person submitting the listing." },
        { p: "5.2. A property owner, landlord, developer or agent submitting a property for listing represents and warrants that:" },
        {
          list: "letter",
          items: [
            { text: "They are the lawful owner of the property or have the necessary authority to advertise, sell, lease or otherwise deal with the property" },
            { text: "The information and documents supplied to OCHWORLD are genuine, accurate and not misleading" },
            { text: "The property is not knowingly presented in a manner that conceals any material defect, dispute, encumbrance, restriction or other relevant circumstance" },
            { text: "They have disclosed any known litigation, acquisition issues, competing interests or other material matters affecting the property" },
            { text: "They have the necessary consent or authority to submit the property and related information for publication." },
          ],
        },
        { p: "5.3. OCHWORLD may require property owners and their representatives to submit title documents, survey plans, building approvals, identification documents, letters of authority, powers of attorney, corporate documents or any other information reasonably required for verification." },
        { p: "5.4. OCHWORLD may conduct preliminary or further due diligence checks before approving or publishing a property listing. Such checks may include title searches, verification of ownership or authority, examination of relevant property documents, searches for known disputes or encumbrances and physical inspection where applicable." },
        { p: "5.5. The extent and nature of verification shall depend on the type of property, the available documentation, the applicable jurisdiction and the specific due diligence procedures adopted by OCHWORLD." },
        { p: "5.6. A property listing shall not be regarded as approved merely because information has been submitted. OCHWORLD reserves the right to request further documents, decline publication, suspend a listing or remove a property from the Platform where it considers that the listing does not satisfy its requirements." },
        { p: "5.7. Property owners and agents shall promptly notify OCHWORLD of any material change affecting a property, including a change in price, ownership, availability, condition, title status, rental terms or authority to sell or let." },
        { p: "5.8. No user shall submit or publish a property listing that is fraudulent, misleading, unlawfully advertised, already disposed of without disclosure, or submitted without the necessary authority." },
        { p: "5.9. OCHWORLD may suspend or remove a listing where there are reasonable grounds to suspect fraud, misrepresentation, competing ownership claims, unauthorised advertising or other circumstances that may expose users or the Company to risk." },
        { p: "5.10. A property listing shall not constitute a guarantee that the property is free from every possible defect, dispute, encumbrance, government acquisition, third-party interest or legal restriction. Users must consider the scope of verification disclosed by OCHWORLD and obtain further professional advice where necessary." },
      ],
    },
    {
      title: "6. Use of Website and Mobile Application",
      blocks: [
        { p: "6.1. Users may access the Platform through supported internet browsers, mobile devices and other authorised means for the purpose of accessing property listings and services made available by OCHWORLD." },
        { p: "6.2. Users may use the Platform to:" },
        {
          list: "letter",
          items: [
            { text: "Search for properties available for sale, rent or short-let" },
            { text: "Submit property listings, subject to the applicable approval and verification requirements" },
            { text: "Request property inspections and arrange viewings" },
            { text: "Communicate with authorised agents, property owners and other relevant service providers" },
            { text: "Access legal consultation, due diligence and other property-related services" },
            { text: "Make enquiries about property management and mortgage or financing opportunities" },
            { text: "Access other services introduced by OCHWORLD from time to time." },
          ],
        },
        { p: "6.3. Users shall not:" },
        {
          list: "letter",
          items: [
            { text: "Use the Platform for any unlawful, fraudulent or unauthorised purpose" },
            { text: "Submit false, misleading or deceptive information" },
            { text: "Interfere with the security, functionality or operation of the Platform" },
            { text: "Attempt to gain unauthorised access to any part of the Platform, its systems or databases" },
            { text: "Upload malicious software, harmful code or materials capable of compromising the Platform" },
            { text: "Use automated systems to extract, copy or collect information from the Platform without prior written permission" },
            { text: "Impersonate another person or misrepresent their identity, authority or relationship with OCHWORLD" },
            { text: "Use the Platform to harass, threaten, defraud or unlawfully discriminate against other users" },
            { text: "Circumvent OCHWORLD's authorised transaction, payment or communication processes for the purpose of committing fraud or unlawfully interfering with a transaction facilitated through the Platform" },
          ],
        },
        { p: "6.4. OCHWORLD may temporarily suspend access to all or part of the Platform for maintenance, upgrades, security reasons or other operational requirements." },
        { p: "6.5. OCHWORLD does not guarantee uninterrupted or error-free access to the Platform and may modify, update or discontinue features where reasonably necessary." },
      ],
    },
    {
      title: "7. Copyrights and Trademarks",
      blocks: [
        { p: "7.1. All intellectual property rights in the Platform, including its software, design, layout, graphics, logos, trademarks, content, databases and other proprietary materials, belong to OCHWORLD or its respective licensors." },
        { p: "7.2. No user shall reproduce, distribute, modify, publish, commercially exploit or otherwise use OCHWORLD's intellectual property without prior written permission, except as permitted by applicable law." },
        { p: "7.3. Property owners, agents and other users who upload photographs, videos, descriptions, documents or other materials to the Platform represent that they own or have the necessary rights and authority to submit such materials." },
        { p: "7.4. By submitting content to the Platform, users grant OCHWORLD a non-exclusive, royalty-free licence to host, display, reproduce, format, publish and distribute such content for the purposes of operating, promoting and providing the Platform's services." },
        { p: "7.5. This licence shall continue for as long as reasonably necessary to fulfil the purposes for which the content was submitted, subject to applicable law and any legitimate request for removal." },
        { p: "7.6. OCHWORLD shall not acquire ownership of a user's intellectual property merely because such content is uploaded to the Platform." },
        { p: "7.7. Users shall not upload materials that infringe the copyright, trademarks, privacy rights or other intellectual property rights of any person." },
      ],
    },
    {
      title: "8. Data Privacy",
      blocks: [
        { p: "8.1. OCHWORLD recognises the importance of protecting users' personal information and shall process personal data in accordance with applicable data protection laws and its Privacy Policy." },
        { p: "8.2. Personal information may be collected and processed for purposes including:" },
        {
          list: "letter",
          items: [
            { text: "Account registration and verification" },
            { text: "Property listing, marketing and management" },
            { text: "Arranging property inspections and viewings" },
            { text: "Facilitating communication between users, agents and service providers" },
            { text: "Providing legal, property management and other requested services" },
            { text: "Processing payments and administering transactions" },
            { text: "Fraud prevention, security and compliance" },
            { text: "Improving the Platform and its services" },
          ],
        },
        { p: "8.3. OCHWORLD may share relevant personal information with authorised employees, agents, property owners, landlords, legal professionals, property managers, payment service providers, mortgage or financing partners and other service providers where necessary for the provision of requested services or where otherwise permitted by law." },
        { p: "8.4. Where a user requests a property inspection, OCHWORLD may share the necessary appointment information with the relevant listing agency or property representative for the purpose of arranging the inspection." },
        { p: "8.5. Users shall ensure that personal information submitted to OCHWORLD is accurate and that they have lawful authority to provide information relating to another person." },
        { p: "8.6. OCHWORLD shall take reasonable technical and organisational measures to protect personal information against unauthorised access, disclosure, alteration, loss or misuse." },
        { p: "8.7. Further information concerning the collection, use, storage, disclosure and protection of personal information shall be contained in OCHWORLD's Privacy Policy." },
      ],
    },
    {
      title: "9. Due Diligence and Audit Rights",
      blocks: [
        { p: "9.1. OCHWORLD may conduct due diligence and verification checks on property owners, landlords, developers, agents, service providers and other users of the Platform as reasonably necessary to protect the integrity of its marketplace." },
        { p: "9.2. Such checks may include identity verification, examination of title documents, verification of authority to sell or let, searches of relevant property records, inspection of properties and other checks considered appropriate to the relevant service." },
        { p: "9.3. Users shall provide accurate information and cooperate with reasonable verification requests made by OCHWORLD." },
        { p: "9.4. OCHWORLD may request additional documentation or clarification where the information supplied is incomplete, inconsistent or insufficient for the intended verification." },
        { p: "9.5. OCHWORLD may suspend, reject or remove a property listing or restrict a user's access where the user fails to provide reasonably requested information or where verification reveals material concerns." },
        { p: "9.6. Users acknowledge that due diligence is subject to the availability, accuracy and accessibility of records and information from relevant authorities, institutions, property owners and other sources." },
        { p: "9.7. Unless expressly stated otherwise in a separate professional engagement, a verification exercise does not amount to an absolute guarantee of title, ownership, physical condition, planning compliance, future market value or freedom from all possible third-party claims." },
        { p: "9.8. OCHWORLD may retain relevant verification records and transaction information in accordance with applicable legal, regulatory and data protection requirements." },
      ],
    },
    {
      title: "10. OCHWORLD'S Role as a Marketplace",
      blocks: [
        { p: "10.1. OCHWORLD operates a property marketplace through which users may discover, advertise, market, buy, sell, rent, let, manage and obtain access to property-related services." },
        { p: "10.2. OCHWORLD may work with trained and authorised agents stationed across different districts and locations. Such agents may be recruited, trained, supervised and managed by the Company and may assist with property marketing, inspections, customer enquiries, viewings, negotiations and other authorised activities." },
        { p: "10.3. Agents operating through OCHWORLD shall comply with the Company's operational procedures, training standards, customer service requirements and applicable policies." },
        { p: "10.4. No agent shall have authority to bind OCHWORLD, receive payments, make contractual commitments or represent that a transaction has been approved by the Company except to the extent expressly authorised." },
        { p: "10.5. Where a property owner engages OCHWORLD for property management, OCHWORLD may provide or coordinate services including tenant sourcing, marketing, inspections, rent administration, tenant communication, maintenance coordination and other agreed management services." },
        { p: "10.6. The appointment of OCHWORLD as property manager shall be subject to the owner's express acceptance of the applicable property management arrangement and the execution of any separate agreement setting out the scope of authority, fees, duties, reporting obligations and other relevant terms." },
        { p: "10.7. OCHWORLD may provide access to independent legal practitioners and other qualified professionals for legal consultation, due diligence, preparation and review of property documents, title verification, C of O processing assistance and other property-related services." },
        { p: "10.8. Where legal services are provided by an independent legal practitioner or law firm, the professional engagement, duties, fees, confidentiality obligations and responsibilities shall be governed by the applicable engagement terms and professional obligations." },
        { p: "10.9. OCHWORLD may facilitate access to mortgage and property financing opportunities through relevant financial institutions or other financing partners. Unless expressly authorised and appropriately licensed, OCHWORLD does not itself act as a bank, mortgage lender or deposit-taking institution." },
        { p: "10.10. OCHWORLD shall not be deemed to be a party to every contract entered into between buyers, sellers, landlords, tenants, agents, property managers, legal practitioners or financing partners merely because such contract was facilitated through the Platform." },
        { p: "10.11. Where OCHWORLD itself provides a property, service or management arrangement as a contracting party, its responsibilities shall be determined by the relevant transaction or service agreement." },
        { p: "10.12. OCHWORLD may establish additional policies, procedures and service-specific terms to regulate particular activities and services made available through the Platform." },
      ],
    },
    {
      title: "11. Limitation and Exclusions of Liability",
      blocks: [
        { p: "11.1. OCHWORLD shall exercise reasonable care in operating the Platform and providing the services it expressly undertakes to provide." },
        { p: "11.2. To the extent permitted by applicable law, OCHWORLD shall not be responsible for:" },
        {
          list: "letter",
          items: [
            { text: "False or misleading information supplied by property owners, landlords, agents or other users, except where OCHWORLD is legally responsible for the relevant publication or representation" },
            { text: "A user's failure to undertake appropriate independent investigations before entering into a property transaction" },
            { text: "Disputes arising directly between buyers and sellers, landlords and tenants, or other users, except to the extent that OCHWORLD has expressly assumed responsibility for the matter" },
            { text: "Acts or omissions of independent service providers, legal practitioners, financial institutions or other third parties, except where liability arises from OCHWORLD's own acts or omissions" },
            { text: "Losses arising from events beyond OCHWORLD's reasonable control" },
            { text: "Any interruption, delay or temporary unavailability of the Platform resulting from maintenance, technical failure or other circumstances beyond its reasonable control" },
          ],
        },
        { p: "11.3. OCHWORLD does not guarantee that every property listed will remain available, that every transaction will be completed, that a property will appreciate in value or that a financing application will be approved." },
        { p: "11.4. Any property verification or due diligence conducted by OCHWORLD shall be limited to the checks actually undertaken and the information reasonably available at the time of verification." },
        { p: "11.5. Nothing in these Terms shall exclude or restrict liability for fraud, fraudulent misrepresentation, wilful misconduct, gross negligence or any liability that cannot lawfully be excluded or restricted under applicable law." },
        { p: "11.6. Nothing in this section shall relieve OCHWORLD of any duty or obligation expressly undertaken under a separate agreement." },
      ],
    },
    {
      title: "12. Indemnification",
      blocks: [
        { p: "12.1. Users agree to indemnify and hold OCHWORLD, its directors, officers, employees and authorised representatives harmless against claims, losses, damages, liabilities, costs and expenses reasonably arising from:" },
        {
          list: "letter",
          items: [
            { text: "Their breach of these Terms;" },
            { text: "The submission of false, misleading or unauthorised property information or documents" },
            { text: "Their infringement of the rights of another person" },
            { text: "Their unlawful or fraudulent use of the Platform" },
            { text: "Their failure to comply with applicable laws or contractual obligations" },
            { text: "Claims arising from property listings, transactions or representations made by them, to the extent attributable to their acts or omissions." },
          ],
        },
        { p: "12.2. The indemnity under this section shall not apply to the extent that the relevant loss or liability arises from the negligence, fraud, wilful misconduct or breach of duty of OCHWORLD or its representatives." },
      ],
    },
    {
      title: "13. Breach of These Terms and Conditions",
      blocks: [
        { p: "13.1. Where a user breaches these Terms or OCHWORLD reasonably suspects fraudulent, unlawful or abusive conduct, the Company may take appropriate action, including:" },
        {
          list: "letter",
          items: [
            { text: "Issuing a warning or requesting corrective action" },
            { text: "Suspending or removing a property listing" },
            { text: "Restricting access to particular services or features" },
            { text: "Temporarily suspending the user's account" },
            { text: "Permanently terminating the user's account" },
            { text: "Taking legal action or reporting the matter to the appropriate authorities where necessary." },
          ],
        },
        { p: "13.2. OCHWORLD may take immediate action where reasonably necessary to prevent fraud, protect users, preserve evidence, comply with applicable law or prevent harm to the Platform." },
        { p: "13.3. Where appropriate, OCHWORLD may give the affected user an opportunity to respond to the alleged breach before taking final action." },
        { p: "13.4. Suspension or termination of an account shall not extinguish any outstanding payment obligation, contractual liability or other obligation that arose before the suspension or termination." },
        { p: "13.5. Where a user's account is terminated, OCHWORLD may retain relevant records to the extent required or permitted by applicable law." },
      ],
    },
    {
      title: "14. Entire Agreement",
      blocks: [
        { p: "14.1. These Terms, together with the applicable policies, guidelines and service-specific agreements incorporated by reference, constitute the agreement between OCHWORLD and the user concerning access to and use of the Platform." },
        { p: "14.2. These Terms supersede previous general understandings or communications relating to the subject matter covered herein, except where a separate written agreement expressly provides otherwise." },
        { p: "14.3. Nothing in this section shall invalidate a separate property sale agreement, tenancy agreement, property management agreement, legal engagement or financing agreement entered into between the relevant parties." },
      ],
    },
    {
      title: "15. Hierarchy",
      blocks: [
        { p: "15.1. Where these Terms conflict with a separate written agreement relating to a specific property transaction or service, the specific agreement shall prevail in respect of the subject matter of that transaction or service, unless the agreement expressly provides otherwise." },
        { p: "15.2. OCHWORLD's applicable policies, guidelines and service-specific terms shall be read together with these Terms." },
        { p: "15.3. Where there is an inconsistency between these Terms and a mandatory provision of applicable law, the relevant legal provision shall prevail to the extent of the inconsistency." },
      ],
    },
    {
      title: "16. Variation",
      blocks: [
        { p: "16.1. OCHWORLD reserves the right to amend, update or revise these Terms from time to time to reflect changes in its operations, services, technology, business practices or applicable legal requirements." },
        { p: "16.2. Revised Terms shall be published on the Platform and shall take effect from the date indicated in the updated version." },
        { p: "16.3. Where a material change is made, OCHWORLD shall take reasonable steps to notify users through the Platform, email or other available communication channels." },
        { p: "16.4. Continued use of the Platform after the effective date of revised Terms shall constitute acceptance of the revised Terms, subject to applicable law." },
      ],
    },
    {
      title: "17. Waiver",
      blocks: [
        { p: "17.1. A failure or delay by OCHWORLD to exercise any right or remedy under these Terms shall not constitute a waiver of that right or remedy." },
        { p: "17.2. Any waiver by OCHWORLD shall be effective only where expressly made in writing by an authorised representative of the Company." },
        { p: "17.3. A waiver in respect of one breach shall not operate as a waiver of any subsequent or continuing breach." },
      ],
    },
    {
      title: "18. Severability",
      blocks: [
        { p: "18.1. If any provision of these Terms is found by a court or other competent authority to be invalid, unlawful or unenforceable, such provision shall be severed or modified to the minimum extent necessary to make it enforceable." },
        { p: "18.2. The invalidity or unenforceability of any provision shall not affect the validity and enforceability of the remaining provisions." },
      ],
    },
    {
      title: "19. Assignment",
      blocks: [
        { p: "19.1. OCHWORLD may assign, transfer or otherwise deal with its rights and obligations under these Terms in connection with a restructuring, merger, acquisition, transfer of business or other lawful corporate arrangement, provided that such assignment does not unlawfully prejudice users' rights." },
        { p: "19.2. Users shall not assign, transfer or delegate their rights or obligations under these Terms without the prior written consent of OCHWORLD." },
      ],
    },
    {
      title: "20. Third-Party Rights",
      blocks: [
        { p: "20.1. These Terms govern the relationship between OCHWORLD and its users and are not intended to confer enforceable rights on any third party except where expressly provided or recognised by applicable law." },
        { p: "20.2. Property owners, landlords, tenants, buyers, sellers, agents, legal practitioners, property managers, financial institutions and other service providers may be subject to separate contractual arrangements governing their respective relationships and responsibilities." },
        { p: "20.3. OCHWORLD shall not be responsible for the independent contractual obligations of third-party service providers except to the extent that it expressly assumes such responsibility or is otherwise liable under applicable law." },
      ],
    },
    {
      title: "21. Law and Jurisdiction",
      blocks: [
        { p: "21.1. These Terms shall be governed by and construed in accordance with the laws of the Federal Republic of Nigeria." },
        { p: "21.2. Any dispute arising out of or in connection with these Terms shall, where appropriate, first be referred to good-faith discussions between the parties with a view to reaching an amicable resolution." },
        { p: "21.3. Where the dispute cannot be resolved amicably, it shall be submitted to the courts of competent jurisdiction in Nigeria, subject to applicable rules governing jurisdiction and venue." },
      ],
    },
    {
      title: "22. Our Company Details and Notices",
      blocks: [
        { p: "22.1. OCHWORLD is operated by:" },
        {
          details: [
            ["Company Name", "OCHWORLD NIG LIMITED"],
            ["Registered Office", ""],
            ["Email Address", ""],
            ["Telephone", ""],
            ["Website", ""],
          ],
        },
        { p: "22.2. Users may contact OCHWORLD through the communication channels stated above for enquiries, complaints, requests for assistance, account-related matters and other communications relating to the Platform." },
        { p: "22.3. OCHWORLD may communicate notices, updates and other information to users electronically through their registered email addresses, telephone numbers, account notifications or notices published on the Platform." },
        { p: "22.4. Users are responsible for ensuring that their contact information remains accurate and accessible." },
        { p: "22.5. Electronic notices sent to the contact details supplied by a user shall be treated as properly communicated, subject to applicable law and any evidence that the communication was not successfully delivered." },
      ],
    },
  ],
};
